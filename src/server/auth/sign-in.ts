import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { authCopy } from "@/content/auth-copy";
import { verifyDummyPassword, verifyPassword } from "@/server/auth/passwords";
import {
  createMemberSession,
  type CreatedMemberSession,
} from "@/server/auth/session";
import { prisma } from "@/server/db/client";
import { sendEmailInBackground } from "@/server/email/mailer";
import { buildAccountLockEmail } from "@/server/email/templates/account-lock-email";
import {
  checkIpRateLimit,
  recordIpFailedAttempt,
} from "@/server/security/rate-limit";
import { signInInputSchema } from "@/validation/auth";

export const MEMBER_SIGNIN_MAX_ATTEMPTS = 5;
export const MEMBER_SIGNIN_LOCK_MS = 60 * 60 * 1000;

export type SignInDbClient = Pick<PrismaClient, "user" | "session" | "$transaction">;

export type SignInOutcome =
  | {
      kind: "success";
      status: 200;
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
      kind: "invalid-credentials";
      code: "INVALID_CREDENTIALS";
      status: 401;
      message: string;
    };

export interface SignInDependencies {
  db?: SignInDbClient;
  now?: Date;
  sendBackgroundEmail?: typeof sendEmailInBackground;
}

function logSignInOutcome(outcome: string): void {
  console.info(`[auth] sign-in outcome=${outcome}`);
}

/**
 * Executes member email + password sign-in with Argon2id dummy timing protection,
 * 5-failure 1-hour account lock, lock-only email notification, and multi-device session issuance.
 */
export async function executeMemberSignIn(
  rawBody: unknown,
  clientIp: string,
  deps: SignInDependencies = {},
): Promise<SignInOutcome> {
  const db = deps.db ?? prisma;
  const now = deps.now ?? new Date();
  const sendBackground = deps.sendBackgroundEmail ?? sendEmailInBackground;

  const ipDecision = checkIpRateLimit(clientIp, { nowMs: now.getTime() });
  if (!ipDecision.allowed) {
    logSignInOutcome("RATE_LIMITED");
    return {
      kind: "rate-limited",
      code: "RATE_LIMITED",
      status: 429,
      message: authCopy.errors.rateLimited,
      retryAfterSeconds: ipDecision.retryAfterSeconds,
    };
  }

  const parsed = signInInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logSignInOutcome("VALIDATION_ERROR");
    return {
      kind: "validation-error",
      code: "VALIDATION_ERROR",
      status: 400,
      message: parsed.error.issues[0]?.message ?? authCopy.errors.generic,
    };
  }

  const input = parsed.data;
  const user = await db.user.findUnique({
    where: { email: input.email },
    select: {
      id: true,
      email: true,
      passwordHash: true,
      status: true,
      failedLogins: true,
      lockedUntil: true,
      deletionScheduledAt: true,
    },
  });

  if (
    !user ||
    !user.passwordHash ||
    user.status !== "ACTIVE" ||
    user.deletionScheduledAt !== null
  ) {
    await verifyDummyPassword(input.password);
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logSignInOutcome("INVALID_CREDENTIALS");
    return {
      kind: "invalid-credentials",
      code: "INVALID_CREDENTIALS",
      status: 401,
      message: authCopy.errors.invalidCredentials,
    };
  }

  if (user.lockedUntil !== null && user.lockedUntil > now) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 1000),
    );
    logSignInOutcome("RATE_LIMITED");
    return {
      kind: "rate-limited",
      code: "RATE_LIMITED",
      status: 429,
      message: authCopy.errors.rateLimited,
      retryAfterSeconds,
    };
  }

  if (user.lockedUntil !== null && user.lockedUntil <= now) {
    await db.user.update({
      where: { id: user.id },
      data: {
        failedLogins: 0,
        lockedUntil: null,
      },
    });
  }

  const passwordValid = await verifyPassword(user.passwordHash, input.password);
  if (!passwordValid) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });

    const updated = await db.user.update({
      where: { id: user.id },
      data: {
        failedLogins: { increment: 1 },
      },
      select: {
        failedLogins: true,
      },
    });

    if (updated.failedLogins >= MEMBER_SIGNIN_MAX_ATTEMPTS) {
      const nextLockedUntil = new Date(now.getTime() + MEMBER_SIGNIN_LOCK_MS);
      const lockApply = await db.user.updateMany({
        where: {
          id: user.id,
          OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }],
        },
        data: {
          lockedUntil: nextLockedUntil,
        },
      });

      if (lockApply.count === 1) {
        const lockEmail = buildAccountLockEmail();
        sendBackground({
          to: user.email,
          subject: lockEmail.subject,
          text: lockEmail.text,
          html: lockEmail.html,
        });
      }

      logSignInOutcome("RATE_LIMITED");
      return {
        kind: "rate-limited",
        code: "RATE_LIMITED",
        status: 429,
        message: authCopy.errors.rateLimited,
        retryAfterSeconds: Math.max(1, Math.ceil(MEMBER_SIGNIN_LOCK_MS / 1000)),
      };
    }

    logSignInOutcome("INVALID_CREDENTIALS");
    return {
      kind: "invalid-credentials",
      code: "INVALID_CREDENTIALS",
      status: 401,
      message: authCopy.errors.invalidCredentials,
    };
  }

  const session = await db.$transaction(async (tx: Prisma.TransactionClient) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        failedLogins: 0,
        lockedUntil: null,
      },
    });
    return createMemberSession(user.id, { db: tx, now });
  });

  logSignInOutcome("OK");
  return {
    kind: "success",
    status: 200,
    session,
  };
}
