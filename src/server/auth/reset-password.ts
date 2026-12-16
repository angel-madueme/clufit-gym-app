import "server-only";
import { after } from "next/server";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { authCopy } from "@/content/auth-copy";
import { isPasswordBreached } from "@/server/auth/breached-passwords";
import { hashResetToken } from "@/server/auth/codes";
import { hashPassword } from "@/server/auth/passwords";
import { generateRandomToken } from "@/server/auth/tokens";
import { prisma } from "@/server/db/client";
import { sendEmail, sendEmailInBackground } from "@/server/email/mailer";
import { buildPasswordChangedEmail } from "@/server/email/templates/password-changed-email";
import { buildResetEmail } from "@/server/email/templates/reset-email";
import {
  checkIpRateLimit,
  reservePasswordResetEmail,
  recordIpFailedAttempt,
} from "@/server/security/rate-limit";
import {
  checkResetTokenInputSchema,
  forgotPasswordInputSchema,
  resetPasswordInputSchema,
} from "@/validation/auth";

export const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;

export type ResetPasswordDbClient = Pick<
  PrismaClient,
  "user" | "passwordResetToken" | "session" | "$transaction"
>;

export type ForgotPasswordOutcome =
  | {
      kind: "accepted";
      status: 200;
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
      kind: "validation-error";
      code: "VALIDATION_ERROR";
      status: 400;
      message: string;
    };

export type CheckResetTokenOutcome =
  | {
      kind: "valid";
      status: 200;
    }
  | {
      kind: "invalid-token";
      code: "INVALID_TOKEN";
      status: 400;
      message: string;
    }
  | {
      kind: "rate-limited";
      code: "RATE_LIMITED";
      status: 429;
      message: string;
      retryAfterSeconds: number;
    };

export type ResetPasswordOutcome =
  | {
      kind: "success";
      status: 200;
    }
  | {
      kind: "invalid-token";
      code: "INVALID_TOKEN";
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
      kind: "validation-error";
      code: "VALIDATION_ERROR";
      status: 400;
      message: string;
    }
  | {
      kind: "rate-limited";
      code: "RATE_LIMITED";
      status: 429;
      message: string;
      retryAfterSeconds: number;
    };

export interface ResetPasswordDeps {
  db?: ResetPasswordDbClient;
  now?: Date;
  checkBreachedPassword?: (password: string) => Promise<boolean>;
  sendDirectEmail?: typeof sendEmail;
  sendBackgroundEmail?: typeof sendEmailInBackground;
  scheduleBackground?: typeof after;
}

function logForgotOutcome(outcome: string): void {
  console.info(`[auth] forgot-password outcome=${outcome}`);
}

function logCheckOutcome(outcome: string): void {
  console.info(`[auth] check-reset-token outcome=${outcome}`);
}

function logResetOutcome(outcome: string): void {
  console.info(`[auth] reset-password outcome=${outcome}`);
}

/**
 * Accepts a forgot-password request with constant response timing/copy,
 * moving account lookup, token generation, and email dispatch into after().
 */
export async function executeForgotPassword(
  rawBody: unknown,
  clientIp: string,
  deps: ResetPasswordDeps = {},
): Promise<ForgotPasswordOutcome> {
  const db = deps.db ?? prisma;
  const now = deps.now ?? new Date();
  const sendDirect = deps.sendDirectEmail ?? sendEmail;
  const schedule = deps.scheduleBackground ?? after;

  const ipDecision = checkIpRateLimit(clientIp, { nowMs: now.getTime() });
  if (!ipDecision.allowed) {
    logForgotOutcome("RATE_LIMITED");
    return {
      kind: "rate-limited",
      code: "RATE_LIMITED",
      status: 429,
      message: authCopy.errors.rateLimited,
      retryAfterSeconds: ipDecision.retryAfterSeconds,
    };
  }

  const parsed = forgotPasswordInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logForgotOutcome("VALIDATION_ERROR");
    return {
      kind: "validation-error",
      code: "VALIDATION_ERROR",
      status: 400,
      message: parsed.error.issues[0]?.message ?? authCopy.errors.generic,
    };
  }

  const normalizedEmail = parsed.data.email;

  schedule(async () => {
    let reservation: ReturnType<typeof reservePasswordResetEmail> | undefined;
    try {
      const user = await db.user.findUnique({
        where: { email: normalizedEmail },
        select: {
          id: true,
          email: true,
          status: true,
          deletionScheduledAt: true,
        },
      });

      if (!user || user.status !== "ACTIVE" || user.deletionScheduledAt !== null) {
        return;
      }

      reservation = reservePasswordResetEmail(user.email, {
        nowMs: now.getTime(),
      });
      if (!reservation.decision.allowed) {
        return;
      }

      const plainToken = generateRandomToken();
      const tokenHash = hashResetToken(plainToken);
      const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);

      await db.$transaction(async (tx: Prisma.TransactionClient) => {
        await tx.passwordResetToken.updateMany({
          where: {
            userId: user.id,
            usedAt: null,
          },
          data: {
            usedAt: now,
          },
        });

        await tx.passwordResetToken.create({
          data: {
            userId: user.id,
            tokenHash,
            expiresAt,
            createdAt: now,
          },
        });
      });

      reservation.commit();

      const emailPayload = buildResetEmail(plainToken);
      await sendDirect({
        to: user.email,
        subject: emailPayload.subject,
        text: emailPayload.text,
        html: emailPayload.html,
      });
    } catch (error: unknown) {
      void error;
      reservation?.release();
      console.error("[auth] forgot-password background failed");
    }
  });

  logForgotOutcome("ACCEPTED");
  return {
    kind: "accepted",
    status: 200,
    message: authCopy.resetPassword.confirmation,
  };
}

/**
 * Checks whether a password-reset token is known, unused, unexpired, and belongs
 * to an active user without consuming the token.
 */
export async function executeCheckResetToken(
  rawBody: unknown,
  clientIp: string,
  deps: ResetPasswordDeps = {},
): Promise<CheckResetTokenOutcome> {
  const db = deps.db ?? prisma;
  const now = deps.now ?? new Date();

  const ipDecision = checkIpRateLimit(clientIp, { nowMs: now.getTime() });
  if (!ipDecision.allowed) {
    logCheckOutcome("RATE_LIMITED");
    return {
      kind: "rate-limited",
      code: "RATE_LIMITED",
      status: 429,
      message: authCopy.errors.rateLimited,
      retryAfterSeconds: ipDecision.retryAfterSeconds,
    };
  }

  const parsed = checkResetTokenInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logCheckOutcome("INVALID_TOKEN");
    return {
      kind: "invalid-token",
      code: "INVALID_TOKEN",
      status: 400,
      message: authCopy.errors.invalidResetToken,
    };
  }

  const tokenHash = hashResetToken(parsed.data.token);
  const record = await db.passwordResetToken.findUnique({
    where: { tokenHash },
    select: {
      id: true,
      usedAt: true,
      expiresAt: true,
      user: {
        select: {
          status: true,
          deletionScheduledAt: true,
        },
      },
    },
  });

  const isValid =
    record !== null &&
    record.usedAt === null &&
    record.expiresAt > now &&
    record.user.status === "ACTIVE" &&
    record.user.deletionScheduledAt === null;

  if (!isValid) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logCheckOutcome("INVALID_TOKEN");
    return {
      kind: "invalid-token",
      code: "INVALID_TOKEN",
      status: 400,
      message: authCopy.errors.invalidResetToken,
    };
  }

  logCheckOutcome("VALID");
  return { kind: "valid", status: 200 };
}

/**
 * Consumes a valid password-reset token in one non-throwing transaction:
 * updates passwordHash, resets failedLogins/lockedUntil, deletes other reset tokens,
 * revokes all sessions, and dispatches the password-changed email via after().
 */
export async function executeResetPassword(
  rawBody: unknown,
  clientIp: string,
  deps: ResetPasswordDeps = {},
): Promise<ResetPasswordOutcome> {
  const db = deps.db ?? prisma;
  const now = deps.now ?? new Date();
  const checkBreached = deps.checkBreachedPassword ?? isPasswordBreached;
  const sendBackground = deps.sendBackgroundEmail ?? sendEmailInBackground;

  const ipDecision = checkIpRateLimit(clientIp, { nowMs: now.getTime() });
  if (!ipDecision.allowed) {
    logResetOutcome("RATE_LIMITED");
    return {
      kind: "rate-limited",
      code: "RATE_LIMITED",
      status: 429,
      message: authCopy.errors.rateLimited,
      retryAfterSeconds: ipDecision.retryAfterSeconds,
    };
  }

  const parsed = resetPasswordInputSchema.safeParse(rawBody);
  if (!parsed.success) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logResetOutcome("VALIDATION_ERROR");
    return {
      kind: "validation-error",
      code: "VALIDATION_ERROR",
      status: 400,
      message: parsed.error.issues[0]?.message ?? authCopy.errors.generic,
    };
  }

  const breached = await checkBreached(parsed.data.password);
  if (breached) {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logResetOutcome("BREACHED_PASSWORD");
    return {
      kind: "breached-password",
      code: "BREACHED_PASSWORD",
      status: 400,
      message: authCopy.errors.breachedPassword,
    };
  }

  const tokenHash = hashResetToken(parsed.data.token);
  const newPasswordHash = await hashPassword(parsed.data.password);

  const txResult = await db.$transaction(
    async (
      tx: Prisma.TransactionClient,
    ): Promise<
      | { kind: "invalid-token" }
      | { kind: "success"; email: string }
    > => {
      const record = await tx.passwordResetToken.findUnique({
        where: { tokenHash },
        select: {
          id: true,
          userId: true,
          usedAt: true,
          expiresAt: true,
          user: {
            select: {
              email: true,
              status: true,
              deletionScheduledAt: true,
            },
          },
        },
      });

      if (
        !record ||
        record.usedAt !== null ||
        record.expiresAt <= now ||
        record.user.status !== "ACTIVE" ||
        record.user.deletionScheduledAt !== null
      ) {
        return { kind: "invalid-token" };
      }

      const claimed = await tx.passwordResetToken.updateMany({
        where: {
          id: record.id,
          usedAt: null,
          expiresAt: { gt: now },
        },
        data: { usedAt: now },
      });

      if (claimed.count !== 1) {
        return { kind: "invalid-token" };
      }

      await tx.user.update({
        where: { id: record.userId },
        data: {
          passwordHash: newPasswordHash,
          failedLogins: 0,
          lockedUntil: null,
        },
      });

      await tx.passwordResetToken.deleteMany({
        where: {
          userId: record.userId,
          id: { not: record.id },
        },
      });

      await tx.session.updateMany({
        where: {
          userId: record.userId,
          revokedAt: null,
        },
        data: {
          revokedAt: now,
        },
      });

      return { kind: "success", email: record.user.email };
    },
  );

  if (txResult.kind === "invalid-token") {
    recordIpFailedAttempt(clientIp, { nowMs: now.getTime() });
    logResetOutcome("INVALID_TOKEN");
    return {
      kind: "invalid-token",
      code: "INVALID_TOKEN",
      status: 400,
      message: authCopy.errors.invalidResetToken,
    };
  }

  const changedEmail = buildPasswordChangedEmail();
  sendBackground({
    to: txResult.email,
    subject: changedEmail.subject,
    text: changedEmail.text,
    html: changedEmail.html,
  });

  logResetOutcome("SUCCESS");
  return { kind: "success", status: 200 };
}
