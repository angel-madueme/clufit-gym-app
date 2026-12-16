import "server-only";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { authCopy } from "@/content/auth-copy";
import { verifyPassword } from "@/server/auth/passwords";
import {
  MEMBER_SIGNIN_LOCK_MS,
  MEMBER_SIGNIN_MAX_ATTEMPTS,
} from "@/server/auth/sign-in";
import { prisma } from "@/server/db/client";
import { sendEmailInBackground } from "@/server/email/mailer";
import { buildAccountDeletionEmail } from "@/server/email/templates/account-deletion-email";
import { getServerEnv } from "@/server/env";
import {
  checkIpRateLimit,
  recordIpFailedAttempt,
} from "@/server/security/rate-limit";
import { deleteAccountInputSchema } from "@/validation/auth";

export type DeleteAccountDbClient = Pick<
  PrismaClient,
  "user" | "session" | "$transaction"
>;

export type DeleteAccountOutcome =
  | {
      kind: "scheduled" | "already-scheduled";
      status: 200;
    }
  | {
      kind: "rate-limited";
      code: "RATE_LIMITED";
      status: 429;
      message: string;
      retryAfterSeconds: number;
    }
  | {
      kind: "invalid-password";
      code: "INVALID_PASSWORD";
      status: 401;
      message: string;
    }
  | {
      kind: "bad-request";
      code: "VALIDATION_ERROR";
      status: 400;
      message: string;
    };

export interface DeleteAccountDependencies {
  db?: DeleteAccountDbClient;
  now?: Date;
  graceDays?: number;
  sendBackgroundEmail?: typeof sendEmailInBackground;
}

function logDeleteOutcome(outcome: string): void {
  console.info(`[auth] delete-account outcome=${outcome}`);
}

/**
 * Schedules soft account deletion after verifying the current member's password,
 * revokes all active sessions in one transaction, and sends the confirmation email via after().
 */
export async function executeDeleteAccount(
  userId: string,
  rawBody: unknown,
  clientIp: string,
  deps: DeleteAccountDependencies = {},
): Promise<DeleteAccountOutcome> {
  const db = deps.db ?? prisma;
  const now = deps.now ?? new Date();
  const sendBackground = deps.sendBackgroundEmail ?? sendEmailInBackground;

  const ipDecision = checkIpRateLimit(clientIp, { nowMs: now.getTime() });
  if (!ipDecision.allowed) {
    logDeleteOutcome("RATE_LIMITED");
    return {
      kind: "rate-limited",
      code: "RATE_LIMITED",
      status: 429,
      message: authCopy.errors.rateLimited,
      retryAfterSeconds: ipDecision.retryAfterSeconds,
    };
  }

  const parsed = deleteAccountInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logDeleteOutcome("VALIDATION_ERROR");
    return {
      kind: "bad-request",
      code: "VALIDATION_ERROR",
      status: 400,
      message: authCopy.errors.generic,
    };
  }

  const user = await db.user.findUnique({
    where: { id: userId },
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

  if (!user || user.status !== "ACTIVE") {
    logDeleteOutcome("INVALID_PASSWORD");
    return {
      kind: "invalid-password",
      code: "INVALID_PASSWORD",
      status: 401,
      message: authCopy.errors.invalidPassword,
    };
  }

  if (user.deletionScheduledAt !== null) {
    logDeleteOutcome("ALREADY_SCHEDULED");
    return {
      kind: "already-scheduled",
      status: 200,
    };
  }

  if (!user.passwordHash) {
    logDeleteOutcome("NO_PASSWORD_HASH");
    return {
      kind: "bad-request",
      code: "VALIDATION_ERROR",
      status: 400,
      message: authCopy.errors.generic,
    };
  }

  if (user.lockedUntil !== null && user.lockedUntil > now) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((user.lockedUntil.getTime() - now.getTime()) / 1000),
    );
    logDeleteOutcome("RATE_LIMITED");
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

  const passwordValid = await verifyPassword(
    user.passwordHash,
    parsed.data.password,
  );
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
      await db.user.updateMany({
        where: {
          id: user.id,
          OR: [{ lockedUntil: null }, { lockedUntil: { lte: now } }],
        },
        data: {
          lockedUntil: nextLockedUntil,
        },
      });

      logDeleteOutcome("RATE_LIMITED");
      return {
        kind: "rate-limited",
        code: "RATE_LIMITED",
        status: 429,
        message: authCopy.errors.rateLimited,
        retryAfterSeconds: Math.max(1, Math.ceil(MEMBER_SIGNIN_LOCK_MS / 1000)),
      };
    }

    logDeleteOutcome("INVALID_PASSWORD");
    return {
      kind: "invalid-password",
      code: "INVALID_PASSWORD",
      status: 401,
      message: authCopy.errors.invalidPassword,
    };
  }

  const graceDays =
    deps.graceDays ?? getServerEnv().ACCOUNT_DELETION_GRACE_DAYS;
  const deleteAfter = new Date(
    now.getTime() + graceDays * 24 * 60 * 60 * 1000,
  );

  const txResult = await db.$transaction(
    async (
      tx: Prisma.TransactionClient,
    ): Promise<"scheduled" | "already-scheduled"> => {
      const claimed = await tx.user.updateMany({
        where: {
          id: user.id,
          deletionScheduledAt: null,
        },
        data: {
          deletionScheduledAt: now,
          deleteAfter,
          failedLogins: 0,
          lockedUntil: null,
        },
      });

      if (claimed.count !== 1) {
        return "already-scheduled";
      }

      await tx.session.updateMany({
        where: {
          userId: user.id,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      return "scheduled";
    },
  );

  if (txResult === "already-scheduled") {
    logDeleteOutcome("ALREADY_SCHEDULED");
    return {
      kind: "already-scheduled",
      status: 200,
    };
  }

  const deletionEmail = buildAccountDeletionEmail(graceDays);
  sendBackground({
    to: user.email,
    subject: deletionEmail.subject,
    text: deletionEmail.text,
    html: deletionEmail.html,
  });

  logDeleteOutcome("SCHEDULED");
  return {
    kind: "scheduled",
    status: 200,
  };
}
