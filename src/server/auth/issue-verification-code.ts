import "server-only";
import { authCopy } from "@/content/auth-copy";
import { generateVerificationCode, hashVerificationCode } from "./codes";
import { VERIFICATION_CODE_TTL_MS, VERIFICATION_RESEND_COOLDOWN_MS } from "./sign-up";
import type { ResendCodeOutcome, VerifyEmailDbClient } from "./verify-email";
import { sendEmailInBackground } from "@/server/email/mailer";
import { buildVerificationEmail } from "@/server/email/templates/verification-email";
import { reserveAccountCodeIssuance } from "@/server/security/rate-limit";

export async function issueVerificationCode({
  db, now, userId, email, sendBackground, expected,
}: {
  db: VerifyEmailDbClient;
  now: Date;
  userId: string;
  email: string;
  sendBackground: typeof sendEmailInBackground;
  expected: { codeHash: string; resendAfter: Date } | null;
}): Promise<ResendCodeOutcome> {
  const reservation = reserveAccountCodeIssuance(userId, now.getTime());
  const limited = (until: Date): ResendCodeOutcome => ({
    kind: "rate-limited", code: "RATE_LIMITED", status: 429,
    message: authCopy.errors.rateLimited,
    retryAfterSeconds: Math.max(1, Math.ceil((until.getTime() - now.getTime()) / 1000)),
  });
  if (!reservation.decision.allowed) {
    return { kind: "rate-limited", code: "RATE_LIMITED", status: 429,
      message: authCopy.errors.rateLimited, retryAfterSeconds: reservation.decision.retryAfterSeconds };
  }
  const plainCode = generateVerificationCode();
  const codeHash = hashVerificationCode(plainCode);
  const resendAfter = new Date(now.getTime() + VERIFICATION_RESEND_COOLDOWN_MS);
  const data = { codeHash, expiresAt: new Date(now.getTime() + VERIFICATION_CODE_TTL_MS),
    resendAfter, wrongAttempts: 0, usedAt: null, createdAt: now };
  let claimed = false;
  try {
    claimed = await db.$transaction(async (tx) => {
      if (!expected) {
        // The unique userId is the initial issuance slot; a concurrent insert loses.
        await tx.emailVerificationCode.create({ data: { userId, ...data } });
        return true;
      }
      const slot = await tx.emailVerificationCode.updateMany({
        where: { userId, codeHash: expected.codeHash, resendAfter: expected.resendAfter },
        data: { resendAfter },
      });
      if (slot.count !== 1) return false;
      // The conditional UPDATE holds the row lock until replacement commits.
      await tx.emailVerificationCode.update({ where: { userId }, data });
      return true;
    });
  } catch (error: unknown) {
    reservation.release();
    if (!(error && typeof error === "object" && "code" in error && error.code === "P2002")) throw error;
  }
  if (!claimed) {
    reservation.release();
    const current = await db.emailVerificationCode.findUnique({ where: { userId }, select: { resendAfter: true } });
    return limited(current?.resendAfter ?? resendAfter);
  }
  reservation.commit();
  const payload = buildVerificationEmail(plainCode);
  sendBackground({ to: email, ...payload });
  return { kind: "success", status: 200, resendAfter: resendAfter.toISOString() };
}
