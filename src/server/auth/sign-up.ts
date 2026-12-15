import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { isPasswordBreached } from "@/server/auth/breached-passwords";
import {
  generateVerificationCode,
  hashVerificationCode,
} from "@/server/auth/codes";
import { hashPassword } from "@/server/auth/passwords";
import {
  createMemberSession,
  type CreatedMemberSession,
} from "@/server/auth/session";
import { prisma } from "@/server/db/client";
import { sendEmailInBackground } from "@/server/email/mailer";
import { buildVerificationEmail } from "@/server/email/templates/verification-email";
import { buildWelcomeEmail } from "@/server/email/templates/welcome-email";
import {
  checkIpRateLimit,
  recordAccountCodeIssued,
  recordIpFailedAttempt,
} from "@/server/security/rate-limit";
import { signUpInputSchema, type SignUpInput } from "@/validation/auth";
import { authCopy } from "@/content/auth-copy";

export const VERIFICATION_CODE_TTL_MS = 10 * 60 * 1000;
export const VERIFICATION_RESEND_COOLDOWN_MS = 60 * 1000;
export const MEMBER_SIGNUP_MAX_ATTEMPTS = 5;
export const MEMBER_SIGNUP_LOCK_MS = 60 * 60 * 1000;

export type SignUpDbClient = Pick<
  PrismaClient,
  "gym" | "member" | "user" | "memberSignupAttempt" | "session" | "$transaction"
>;

export type SignUpErrorCode =
  | "REFUSAL"
  | "BREACHED_PASSWORD"
  | "RATE_LIMITED"
  | "VALIDATION_ERROR";

export type SignUpOutcome =
  | {
      kind: "success";
      status: 201;
      session: CreatedMemberSession;
    }
  | {
      kind: "rate-limited";
      code: "RATE_LIMITED";
      status: 429;
      message: string;
      retryAfterSeconds: number;
    }
  | {
      kind: "validation-error";
      code: "VALIDATION_ERROR";
      status: 400;
      message: string;
    }
  | {
      kind: "breached-password";
      code: "BREACHED_PASSWORD";
      status: 400;
      message: string;
    }
  | {
      kind: "refused";
      code: "REFUSAL";
      status: 400;
      message: string;
    };

export interface SignUpDependencies {
  db?: SignUpDbClient;
  now?: Date;
  checkBreachedPassword?: (password: string) => Promise<boolean>;
  sendBackgroundEmail?: typeof sendEmailInBackground;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    error !== null &&
    typeof error === "object" &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2002"
  );
}

async function recordMemberSignupRefusal(
  db: SignUpDbClient,
  gymId: string,
  memberNumber: string,
  now: Date,
): Promise<{ blockedNow: boolean }> {
  const existing = await db.memberSignupAttempt.findUnique({
    where: {
      gymId_memberNumber: { gymId, memberNumber },
    },
    select: {
      failedAttempts: true,
      lockedUntil: true,
      windowStart: true,
    },
  });

  const windowExpired =
    !existing ||
    (existing.lockedUntil !== null && existing.lockedUntil <= now) ||
    now.getTime() - existing.windowStart.getTime() >= MEMBER_SIGNUP_LOCK_MS;

  const nextAttempts = windowExpired ? 1 : existing.failedAttempts + 1;
  const nextWindowStart = windowExpired ? now : existing.windowStart;
  const nextLockedUntil =
    nextAttempts >= MEMBER_SIGNUP_MAX_ATTEMPTS
      ? new Date(now.getTime() + MEMBER_SIGNUP_LOCK_MS)
      : null;

  await db.memberSignupAttempt.upsert({
    where: {
      gymId_memberNumber: { gymId, memberNumber },
    },
    create: {
      gymId,
      memberNumber,
      failedAttempts: nextAttempts,
      lockedUntil: nextLockedUntil,
      windowStart: nextWindowStart,
    },
    update: {
      failedAttempts: nextAttempts,
      lockedUntil: nextLockedUntil,
      windowStart: nextWindowStart,
    },
  });

  return { blockedNow: nextLockedUntil !== null };
}

async function runRefusalPath(
  db: SignUpDbClient,
  clientIp: string,
  gymId: string,
  memberNumber: string,
  now: Date,
): Promise<SignUpOutcome> {
  // Record both the IP failure and member-number refusal; never send lock email in this step.
  recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
  await recordMemberSignupRefusal(db, gymId, memberNumber, now);
  return {
    kind: "refused",
    code: "REFUSAL",
    status: 400,
    message: authCopy.errors.signUpRefusal,
  };
}

/**
 * Executes the server-side sign-up workflow after HTTP Origin and IP checks.
 */
export async function executeMemberSignUp(
  rawBody: unknown,
  clientIp: string,
  deps: SignUpDependencies = {},
): Promise<SignUpOutcome> {
  const db = deps.db ?? prisma;
  const now = deps.now ?? new Date();
  const checkBreached = deps.checkBreachedPassword ?? isPasswordBreached;
  const sendBackground = deps.sendBackgroundEmail ?? sendEmailInBackground;

  const ipDecision = checkIpRateLimit(clientIp, { nowMs: now.getTime() });
  if (!ipDecision.allowed) {
    return {
      kind: "rate-limited",
      code: "RATE_LIMITED",
      status: 429,
      message: authCopy.errors.rateLimited,
      retryAfterSeconds: ipDecision.retryAfterSeconds,
    };
  }

  const parsed = signUpInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    return {
      kind: "validation-error",
      code: "VALIDATION_ERROR",
      status: 400,
      message:
        parsed.error.issues[0]?.message ?? authCopy.errors.signUpRefusal,
    };
  }

  const input: SignUpInput = parsed.data;

  const breached = await checkBreached(input.password);
  if (breached) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    return {
      kind: "breached-password",
      code: "BREACHED_PASSWORD",
      status: 400,
      message: authCopy.errors.breachedPassword,
    };
  }

  // Version 1 serves one gym (AGENTS.md / PRD 5.2); load the seeded/single Gym record.
  const gym = await db.gym.findFirst({
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (!gym) {
    return {
      kind: "refused",
      code: "REFUSAL",
      status: 400,
      message: authCopy.errors.signUpRefusal,
    };
  }

  const memberAttempt = await db.memberSignupAttempt.findUnique({
    where: {
      gymId_memberNumber: { gymId: gym.id, memberNumber: input.memberNumber },
    },
    select: {
      lockedUntil: true,
    },
  });

  if (memberAttempt?.lockedUntil && memberAttempt.lockedUntil > now) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((memberAttempt.lockedUntil.getTime() - now.getTime()) / 1000),
    );
    return {
      kind: "rate-limited",
      code: "RATE_LIMITED",
      status: 429,
      message: authCopy.errors.rateLimited,
      retryAfterSeconds,
    };
  }

  const [member, existingEmailUser] = await Promise.all([
    db.member.findUnique({
      where: {
        gymId_memberNumber: {
          gymId: gym.id,
          memberNumber: input.memberNumber,
        },
      },
      select: {
        id: true,
        phone: true,
        account: { select: { id: true } },
      },
    }),
    db.user.findUnique({
      where: { email: input.email },
      select: { id: true },
    }),
  ]);

  const matchesRecord =
    member !== null &&
    member.phone === input.phone &&
    member.account === null &&
    existingEmailUser === null;

  if (!matchesRecord) {
    return runRefusalPath(db, clientIp, gym.id, input.memberNumber, now);
  }

  // Hash password and generate verification secrets before opening the transaction.
  const passwordHash = await hashPassword(input.password);
  const plainVerificationCode = generateVerificationCode();
  const codeHash = hashVerificationCode(plainVerificationCode);
  const codeExpiresAt = new Date(now.getTime() + VERIFICATION_CODE_TTL_MS);
  const codeResendAfter = new Date(
    now.getTime() + VERIFICATION_RESEND_COOLDOWN_MS,
  );

  let createdUserId: string;
  try {
    const result = await db.$transaction(
      async (tx: Prisma.TransactionClient) => {
        const user = await tx.user.create({
          data: {
            memberId: member.id,
            email: input.email,
            fullName: input.fullName,
            passwordHash,
            privacyAcceptedAt: now,
            emailVerifiedAt: null,
          },
          select: { id: true },
        });

        await tx.emailVerificationCode.create({
          data: {
            userId: user.id,
            codeHash,
            wrongAttempts: 0,
            expiresAt: codeExpiresAt,
            resendAfter: codeResendAfter,
          },
        });

        await tx.memberSignupAttempt.deleteMany({
          where: {
            gymId: gym.id,
            memberNumber: input.memberNumber,
          },
        });

        return user;
      },
    );
    createdUserId = result.id;
  } catch (error: unknown) {
    if (isUniqueConstraintError(error)) {
      return runRefusalPath(db, clientIp, gym.id, input.memberNumber, now);
    }
    throw error;
  }

  const session = await createMemberSession(createdUserId, { db, now });
  recordAccountCodeIssued(createdUserId, { nowMs: now.getTime() });

  // Schedule verification email first, then welcome email (FR-7) via after().
  const verificationEmail = buildVerificationEmail(plainVerificationCode);
  sendBackground({
    to: input.email,
    subject: verificationEmail.subject,
    text: verificationEmail.text,
    html: verificationEmail.html,
  });

  const welcomeEmail = buildWelcomeEmail();
  sendBackground({
    to: input.email,
    subject: welcomeEmail.subject,
    text: welcomeEmail.text,
    html: welcomeEmail.html,
  });

  return {
    kind: "success",
    status: 201,
    session,
  };
}
