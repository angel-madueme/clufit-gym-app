import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import {
  GOOGLE_PENDING_TTL_SECONDS,
  isGooglePendingCookiePayload,
  openSignedCookiePayload,
  resolveGoogleDisplayName,
} from "@/server/auth/google";
import {
  createMemberSession,
  type CreatedMemberSession,
} from "@/server/auth/session";
import {
  isUniqueConstraintError,
  runRefusalPath,
} from "@/server/auth/sign-up";
import { prisma } from "@/server/db/client";
import { sendEmailInBackground } from "@/server/email/mailer";
import { buildWelcomeEmail } from "@/server/email/templates/welcome-email";
import { getMemberClaimSwitch, getServerEnv } from "@/server/env";
import {
  checkIpRateLimit,
  recordIpFailedAttempt,
} from "@/server/security/rate-limit";
import { completeGoogleSignUpInputSchema } from "@/validation/auth";
import { authCopy } from "@/content/auth-copy";

export type GoogleCompleteDbClient = Pick<
  PrismaClient,
  | "gym"
  | "member"
  | "user"
  | "oAuthIdentity"
  | "memberSignupAttempt"
  | "session"
  | "$transaction"
>;

export type GoogleCompleteOutcome =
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
      kind: "session-expired";
      code: "SESSION_EXPIRED";
      status: 400;
      message: string;
    }
  | {
      kind: "validation-error";
      code: "VALIDATION_ERROR";
      status: 400;
      message: string;
    }
  | {
      kind: "refused";
      code: "REFUSAL";
      status: 400;
      message: string;
    };

export interface GoogleCompleteDependencies {
  db?: GoogleCompleteDbClient;
  now?: Date;
  env?: ReturnType<typeof getServerEnv>;
  sendBackgroundEmail?: typeof sendEmailInBackground;
}

async function runGoogleRefusalPath(
  db: GoogleCompleteDbClient,
  clientIp: string,
  gymId: string,
  memberNumber: string,
  now: Date,
): Promise<GoogleCompleteOutcome> {
  const outcome = await runRefusalPath(db, clientIp, gymId, memberNumber, now);
  if (outcome.kind === "rate-limited") return outcome;
  return {
    kind: "refused",
    code: "REFUSAL",
    status: 400,
    message: authCopy.errors.signUpRefusal,
  };
}

export async function executeGoogleCompleteSignUp(
  rawBody: unknown,
  pendingCookieRaw: string | undefined,
  clientIp: string,
  deps: GoogleCompleteDependencies = {},
): Promise<GoogleCompleteOutcome> {
  const env = deps.env ?? getServerEnv();
  const now = deps.now ?? new Date();
  const db = deps.db ?? prisma;
  const sendBackground = deps.sendBackgroundEmail ?? sendEmailInBackground;
  const allowWithoutEmail = deps.env
    ? env.ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL
    : getMemberClaimSwitch();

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

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return {
      kind: "session-expired",
      code: "SESSION_EXPIRED",
      status: 400,
      message: authCopy.errors.googleFailed,
    };
  }

  const pending = openSignedCookiePayload(
    pendingCookieRaw,
    env.SESSION_SECRET,
    now.getTime(),
    isGooglePendingCookiePayload,
  );
  if (!pending) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    return {
      kind: "session-expired",
      code: "SESSION_EXPIRED",
      status: 400,
      message: authCopy.errors.googleFailed,
    };
  }

  // Enforce the approved pending-cookie lifetime even if a signed payload is malformed.
  if (pending.exp - now.getTime() > GOOGLE_PENDING_TTL_SECONDS * 1000) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    return {
      kind: "session-expired",
      code: "SESSION_EXPIRED",
      status: 400,
      message: authCopy.errors.googleFailed,
    };
  }

  const parsed = completeGoogleSignUpInputSchema.safeParse(rawBody);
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

  const { memberNumber } = parsed.data;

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
      gymId_memberNumber: { gymId: gym.id, memberNumber },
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

  const [member, existingEmailUser, existingIdentity] = await Promise.all([
    db.member.findUnique({
      where: {
        gymId_memberNumber: {
          gymId: gym.id,
          memberNumber,
        },
      },
      select: {
        id: true,
        email: true,
        account: { select: { id: true } },
      },
    }),
    db.user.findUnique({
      where: { email: pending.email },
      select: { id: true },
    }),
    db.oAuthIdentity.findUnique({
      where: {
        provider_subject: { provider: "GOOGLE", subject: pending.sub },
      },
      select: { id: true },
    }),
  ]);

  const matchesRecord =
    member !== null &&
    (member.email !== null
      ? member.email.trim().toLowerCase() === pending.email
      : allowWithoutEmail) &&
    member.account === null &&
    existingEmailUser === null &&
    existingIdentity === null;

  if (!matchesRecord) {
    return runGoogleRefusalPath(db, clientIp, gym.id, memberNumber, now);
  }

  const fullName = resolveGoogleDisplayName(
    pending.name,
    undefined,
    pending.email,
  );

  let session: CreatedMemberSession;
  try {
    session = await db.$transaction(async (tx: Prisma.TransactionClient) => {
      const user = await tx.user.create({
        data: {
          memberId: member.id,
          email: pending.email,
          fullName,
          passwordHash: null,
          privacyAcceptedAt: now,
          emailVerifiedAt: now,
        },
        select: { id: true },
      });

      await tx.oAuthIdentity.create({
        data: {
          userId: user.id,
          provider: "GOOGLE",
          subject: pending.sub,
        },
      });

      await tx.memberSignupAttempt.deleteMany({
        where: {
          gymId: gym.id,
          memberNumber,
        },
      });

      return createMemberSession(user.id, { db: tx, now });
    });
  } catch (error: unknown) {
    if (isUniqueConstraintError(error)) {
      return runGoogleRefusalPath(db, clientIp, gym.id, memberNumber, now);
    }
    throw error;
  }

  const welcomeEmail = buildWelcomeEmail();
  sendBackground({
    to: pending.email,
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
