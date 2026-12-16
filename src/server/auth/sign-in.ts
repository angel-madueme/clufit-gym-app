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
  ACCOUNT_FAILURE_LIMIT,
  ACCOUNT_LOCK_MS,
  checkIpRateLimit,
  recordIpFailedAttempt,
} from "@/server/security/rate-limit";
import { checkSignInThrottle, recordSignInFailure, clearSignInFailures } from "@/server/security/sign-in-throttle";
import { signInInputSchema } from "@/validation/auth";

export const MEMBER_SIGNIN_MAX_ATTEMPTS = ACCOUNT_FAILURE_LIMIT;
export const MEMBER_SIGNIN_LOCK_MS = ACCOUNT_LOCK_MS;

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
  const limited = (retryAfterSeconds: number): SignInOutcome => {
    logSignInOutcome("RATE_LIMITED");
    return ({
    kind: "rate-limited", code: "RATE_LIMITED", status: 429,
    message: authCopy.errors.rateLimited, retryAfterSeconds,
  });
  };
  const refuse = (): SignInOutcome => {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    const decision = recordSignInFailure(input.email, now.getTime());
    if (decision.allowed) logSignInOutcome("INVALID_CREDENTIALS");
    return decision.allowed ? {
      kind: "invalid-credentials", code: "INVALID_CREDENTIALS", status: 401,
      message: authCopy.errors.invalidCredentials,
    } : limited(decision.retryAfterSeconds);
  };
  // The public throttle is independent of account existence and persistent lock state.
  const throttle = checkSignInThrottle(input.email, now.getTime());
  if (!throttle.allowed) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    return limited(throttle.retryAfterSeconds);
  }

  const user = await db.user.findUnique({
    where: { email: input.email },
    select: { id: true, email: true, passwordHash: true, status: true,
      failedLogins: true, lockedUntil: true, deletionScheduledAt: true },
  });
  if (!user || !user.passwordHash || user.status !== "ACTIVE" ||
      user.deletionScheduledAt !== null || (user.lockedUntil !== null && user.lockedUntil > now)) {
    await verifyDummyPassword(input.password);
    return refuse();
  }

  if (user.lockedUntil !== null && user.lockedUntil <= now) {
    await db.user.updateMany({
      where: { id: user.id, lockedUntil: { lte: now } },
      data: { failedLogins: 0, lockedUntil: null },
    });
  }
  if (!await verifyPassword(user.passwordHash, input.password)) {
    const updated = await db.user.update({
      where: { id: user.id }, data: { failedLogins: { increment: 1 } },
      select: { failedLogins: true },
    });
    if (updated.failedLogins >= MEMBER_SIGNIN_MAX_ATTEMPTS) {
      const applied = await db.user.updateMany({
        where: { id: user.id, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] },
        data: { lockedUntil: new Date(now.getTime() + MEMBER_SIGNIN_LOCK_MS) },
      });
      if (applied.count === 1) {
        sendBackground({ to: user.email, ...buildAccountLockEmail() });
      }
    }
    return refuse();
  }

  const session = await db.$transaction(async (tx: Prisma.TransactionClient) => {
    // This write locks the account row until session creation commits. Recheck the
    // checked password too, so a concurrent reset cannot authorize an old password.
    const eligible = await tx.user.updateMany({
      where: { id: user.id, passwordHash: user.passwordHash, status: "ACTIVE",
        deletionScheduledAt: null, OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }] },
      data: { failedLogins: 0, lockedUntil: null },
    });
    if (eligible.count !== 1) return null;
    return createMemberSession(user.id, { db: tx, now });
  });
  if (!session) return refuse();
  clearSignInFailures(input.email);
  logSignInOutcome("OK");
  return { kind: "success", status: 200, session };
}
