import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { authCopy } from "@/content/auth-copy";
import {
  generateVerificationCode,
  hashVerificationCode,
  verifyVerificationCodeHash,
} from "@/server/auth/codes";
import { getCurrentUser, type CurrentUser } from "@/server/auth/get-current-user";
import {
  VERIFICATION_CODE_TTL_MS,
  VERIFICATION_RESEND_COOLDOWN_MS,
} from "@/server/auth/sign-up";
import { prisma } from "@/server/db/client";
import { sendEmailInBackground } from "@/server/email/mailer";
import { buildVerificationEmail } from "@/server/email/templates/verification-email";
import {
  checkAccountCodeIssuanceLimit,
  checkIpRateLimit,
  recordAccountCodeIssued,
  recordIpFailedAttempt,
} from "@/server/security/rate-limit";
import { verificationCodeSchema } from "@/validation/auth";

export const MAX_VERIFICATION_WRONG_ATTEMPTS = 5;

export type VerifyEmailDbClient = Pick<
  PrismaClient,
  "emailVerificationCode" | "user" | "$transaction"
>;

export type VerifyEmailOutcome =
  | {
      kind: "success";
      status: 200;
    }
  | {
      kind: "unauthenticated";
      code: "UNAUTHENTICATED";
      status: 401;
      message: string;
    }
  | {
      kind: "rate-limited";
      code: "RATE_LIMITED";
      status: 429;
      message: string;
      retryAfterSeconds: number;
    }
  | {
      kind: "invalid-code";
      code: "INVALID_CODE";
      status: 400;
      message: string;
    }
  | {
      kind: "expired-code";
      code: "EXPIRED_CODE";
      status: 400;
      message: string;
    }
  | {
      kind: "too-many-attempts";
      code: "TOO_MANY_ATTEMPTS";
      status: 400;
      message: string;
    };

export type ResendCodeOutcome =
  | {
      kind: "success";
      status: 200;
      resendAfter: string;
    }
  | {
      kind: "already-verified";
      status: 200;
    }
  | {
      kind: "unauthenticated";
      code: "UNAUTHENTICATED";
      status: 401;
      message: string;
    }
  | {
      kind: "rate-limited";
      code: "RATE_LIMITED";
      status: 429;
      message: string;
      retryAfterSeconds: number;
    };

export interface VerifyEmailDeps {
  db?: VerifyEmailDbClient;
  now?: Date;
  currentUser?: CurrentUser | null;
  sendBackgroundEmail?: typeof sendEmailInBackground;
}

function logVerifyOutcome(outcome: string, attempts: number): void {
  console.info(`[auth] verify-email outcome=${outcome} attempts=${attempts}`);
}

function logRequestCodeOutcome(outcome: string, attempts: number): void {
  console.info(`[auth] request-code outcome=${outcome} attempts=${attempts}`);
}

/** Verifies an authenticated member's 6-digit email verification code atomically. */
export async function executeVerifyEmail(
  rawBody: unknown,
  clientIp: string,
  deps: VerifyEmailDeps = {},
): Promise<VerifyEmailOutcome> {
  const db = deps.db ?? prisma;
  const now = deps.now ?? new Date();

  const ipDecision = checkIpRateLimit(clientIp, { nowMs: now.getTime() });
  if (!ipDecision.allowed) {
    logVerifyOutcome("RATE_LIMITED", 0);
    return {
      kind: "rate-limited",
      code: "RATE_LIMITED",
      status: 429,
      message: authCopy.errors.rateLimited,
      retryAfterSeconds: ipDecision.retryAfterSeconds,
    };
  }

  const user =
    deps.currentUser !== undefined ? deps.currentUser : await getCurrentUser({ now });
  if (!user) {
    logVerifyOutcome("UNAUTHENTICATED", 0);
    return {
      kind: "unauthenticated",
      code: "UNAUTHENTICATED",
      status: 401,
      message: authCopy.errors.generic,
    };
  }

  if (user.emailVerified) {
    logVerifyOutcome("OK", 0);
    return { kind: "success", status: 200 };
  }

  const rawCode =
    rawBody !== null &&
    typeof rawBody === "object" &&
    "code" in rawBody &&
    typeof (rawBody as { code?: unknown }).code === "string"
      ? (rawBody as { code: string }).code
      : "";

  const parsedCode = verificationCodeSchema.safeParse(rawCode);
  if (!parsedCode.success) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logVerifyOutcome("INVALID_CODE", 0);
    return {
      kind: "invalid-code",
      code: "INVALID_CODE",
      status: 400,
      message: authCopy.errors.invalidCode,
    };
  }

  const challenge = await db.emailVerificationCode.findUnique({
    where: { userId: user.userId },
    select: {
      id: true,
      codeHash: true,
      wrongAttempts: true,
      expiresAt: true,
      usedAt: true,
    },
  });

  if (!challenge || challenge.usedAt !== null) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logVerifyOutcome("EXPIRED_CODE", challenge?.wrongAttempts ?? 0);
    return {
      kind: "expired-code",
      code: "EXPIRED_CODE",
      status: 400,
      message: authCopy.errors.expiredCode,
    };
  }

  if (challenge.wrongAttempts >= MAX_VERIFICATION_WRONG_ATTEMPTS) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logVerifyOutcome("TOO_MANY_ATTEMPTS", challenge.wrongAttempts);
    return {
      kind: "too-many-attempts",
      code: "TOO_MANY_ATTEMPTS",
      status: 400,
      message: authCopy.errors.tooManyWrongCodes,
    };
  }

  if (challenge.expiresAt <= now) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logVerifyOutcome("EXPIRED_CODE", challenge.wrongAttempts);
    return {
      kind: "expired-code",
      code: "EXPIRED_CODE",
      status: 400,
      message: authCopy.errors.expiredCode,
    };
  }

  if (!verifyVerificationCodeHash(parsedCode.data, challenge.codeHash)) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    const updated = await db.emailVerificationCode.update({
      where: { id: challenge.id },
      data: { wrongAttempts: { increment: 1 } },
      select: { wrongAttempts: true },
    });

    if (updated.wrongAttempts >= MAX_VERIFICATION_WRONG_ATTEMPTS) {
      logVerifyOutcome("TOO_MANY_ATTEMPTS", updated.wrongAttempts);
      return {
        kind: "too-many-attempts",
        code: "TOO_MANY_ATTEMPTS",
        status: 400,
        message: authCopy.errors.tooManyWrongCodes,
      };
    }

    logVerifyOutcome("INVALID_CODE", updated.wrongAttempts);
    return {
      kind: "invalid-code",
      code: "INVALID_CODE",
      status: 400,
      message: authCopy.errors.invalidCode,
    };
  }

  const txOutcome = await db.$transaction(
    async (
      tx: Prisma.TransactionClient,
    ): Promise<
      | { kind: "success"; attempts: number }
      | { kind: "too-many-attempts"; attempts: number }
      | { kind: "expired-code"; attempts: number }
    > => {
      const codeUpdate = await tx.emailVerificationCode.updateMany({
        where: {
          id: challenge.id,
          usedAt: null,
          wrongAttempts: { lt: MAX_VERIFICATION_WRONG_ATTEMPTS },
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (codeUpdate.count !== 1) {
        const latest = await tx.emailVerificationCode.findUnique({
          where: { id: challenge.id },
          select: { wrongAttempts: true },
        });
        const attempts = latest?.wrongAttempts ?? challenge.wrongAttempts;
        return attempts >= MAX_VERIFICATION_WRONG_ATTEMPTS
          ? { kind: "too-many-attempts", attempts }
          : { kind: "expired-code", attempts };
      }

      await tx.user.update({
        where: { id: user.userId },
        data: { emailVerifiedAt: now },
      });

      return { kind: "success", attempts: challenge.wrongAttempts };
    },
  );

  if (txOutcome.kind === "too-many-attempts") {
    logVerifyOutcome("TOO_MANY_ATTEMPTS", txOutcome.attempts);
    return {
      kind: "too-many-attempts",
      code: "TOO_MANY_ATTEMPTS",
      status: 400,
      message: authCopy.errors.tooManyWrongCodes,
    };
  }

  if (txOutcome.kind === "expired-code") {
    logVerifyOutcome("EXPIRED_CODE", txOutcome.attempts);
    return {
      kind: "expired-code",
      code: "EXPIRED_CODE",
      status: 400,
      message: authCopy.errors.expiredCode,
    };
  }

  logVerifyOutcome("OK", txOutcome.attempts);
  return { kind: "success", status: 200 };
}

async function issueVerificationCode({
  db,
  now,
  userId,
  email,
  sendBackground,
}: {
  db: VerifyEmailDbClient;
  now: Date;
  userId: string;
  email: string;
  sendBackground: typeof sendEmailInBackground;
}): Promise<ResendCodeOutcome> {
  const hourlyLimit = checkAccountCodeIssuanceLimit(userId, {
    nowMs: now.getTime(),
  });
  if (!hourlyLimit.allowed) {
    return {
      kind: "rate-limited",
      code: "RATE_LIMITED",
      status: 429,
      message: authCopy.errors.rateLimited,
      retryAfterSeconds: hourlyLimit.retryAfterSeconds,
    };
  }

  const plainCode = generateVerificationCode();
  const codeHash = hashVerificationCode(plainCode);
  const expiresAt = new Date(now.getTime() + VERIFICATION_CODE_TTL_MS);
  const resendAfter = new Date(now.getTime() + VERIFICATION_RESEND_COOLDOWN_MS);

  await db.emailVerificationCode.upsert({
    where: { userId },
    create: {
      userId,
      codeHash,
      wrongAttempts: 0,
      expiresAt,
      resendAfter,
      usedAt: null,
      createdAt: now,
    },
    update: {
      codeHash,
      wrongAttempts: 0,
      expiresAt,
      resendAfter,
      usedAt: null,
      createdAt: now,
    },
  });

  recordAccountCodeIssued(userId, { nowMs: now.getTime() });

  const verificationEmail = buildVerificationEmail(plainCode);
  sendBackground({
    to: email,
    subject: verificationEmail.subject,
    text: verificationEmail.text,
    html: verificationEmail.html,
  });

  return {
    kind: "success",
    status: 200,
    resendAfter: resendAfter.toISOString(),
  };
}

/**
 * Ensures an unverified member has an active code when opening the verification pop-up.
 * Idempotent: returns the stored resend time without sending mail when an unexpired,
 * unused code already exists.
 */
export async function executeRequestVerificationCode(
  clientIp: string,
  deps: VerifyEmailDeps = {},
): Promise<ResendCodeOutcome> {
  const db = deps.db ?? prisma;
  const now = deps.now ?? new Date();
  const sendBackground = deps.sendBackgroundEmail ?? sendEmailInBackground;

  const ipDecision = checkIpRateLimit(clientIp, { nowMs: now.getTime() });
  if (!ipDecision.allowed) {
    logRequestCodeOutcome("RATE_LIMITED", 0);
    return {
      kind: "rate-limited",
      code: "RATE_LIMITED",
      status: 429,
      message: authCopy.errors.rateLimited,
      retryAfterSeconds: ipDecision.retryAfterSeconds,
    };
  }

  const user =
    deps.currentUser !== undefined ? deps.currentUser : await getCurrentUser({ now });
  if (!user) {
    logRequestCodeOutcome("UNAUTHENTICATED", 0);
    return {
      kind: "unauthenticated",
      code: "UNAUTHENTICATED",
      status: 401,
      message: authCopy.errors.generic,
    };
  }

  if (user.emailVerified) {
    logRequestCodeOutcome("ALREADY_VERIFIED", 0);
    return { kind: "already-verified", status: 200 };
  }

  const existing = await db.emailVerificationCode.findUnique({
    where: { userId: user.userId },
    select: {
      wrongAttempts: true,
      expiresAt: true,
      usedAt: true,
      resendAfter: true,
    },
  });

  if (existing && existing.usedAt === null && existing.expiresAt > now) {
    logRequestCodeOutcome("REUSED", existing.wrongAttempts);
    return {
      kind: "success",
      status: 200,
      resendAfter: existing.resendAfter.toISOString(),
    };
  }

  const issued = await issueVerificationCode({
    db,
    now,
    userId: user.userId,
    email: user.email,
    sendBackground,
  });
  logRequestCodeOutcome(
    issued.kind === "rate-limited" ? "RATE_LIMITED" : "SENT",
    0,
  );
  return issued;
}

/**
 * Replaces the account's active EmailVerificationCode row with a new 6-digit code,
 * respecting the 60s stored resend cooldown and 5-codes-per-hour account cap.
 */
export async function executeResendVerificationCode(
  clientIp: string,
  deps: VerifyEmailDeps = {},
): Promise<ResendCodeOutcome> {
  const db = deps.db ?? prisma;
  const now = deps.now ?? new Date();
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

  const user =
    deps.currentUser !== undefined ? deps.currentUser : await getCurrentUser({ now });
  if (!user) {
    return {
      kind: "unauthenticated",
      code: "UNAUTHENTICATED",
      status: 401,
      message: authCopy.errors.generic,
    };
  }

  if (user.emailVerified) {
    return { kind: "already-verified", status: 200 };
  }

  const existing = await db.emailVerificationCode.findUnique({
    where: { userId: user.userId },
    select: { resendAfter: true },
  });

  if (existing && existing.resendAfter > now) {
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((existing.resendAfter.getTime() - now.getTime()) / 1000),
    );
    return {
      kind: "rate-limited",
      code: "RATE_LIMITED",
      status: 429,
      message: authCopy.errors.rateLimited,
      retryAfterSeconds,
    };
  }

  return issueVerificationCode({
    db,
    now,
    userId: user.userId,
    email: user.email,
    sendBackground,
  });
}
