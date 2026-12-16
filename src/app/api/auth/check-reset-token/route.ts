import { NextResponse } from "next/server";
import { authCopy } from "@/content/auth-copy";
import { executeCheckResetToken } from "@/server/auth/reset-password";
import { checkPreBodyRateLimit } from "@/server/security/pre-body-rate-limit";
import { recordIpFailedAttempt } from "@/server/security/rate-limit";
import {
  hasJsonContentType,
  hasValidOrigin,
} from "@/server/security/request-guards";

/**
 * Verifies whether a password-reset token is known, unused, and unexpired
 * without consuming it (FR-9).
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!hasValidOrigin(request) || !hasJsonContentType(request)) {
    console.info("[auth] check-reset-token outcome=FORBIDDEN");
    return NextResponse.json(
      { code: "FORBIDDEN", error: authCopy.errors.generic },
      { status: 403 },
    );
  }

  const guard = checkPreBodyRateLimit(request);
  if (guard.response) return guard.response;
  const { clientIp } = guard;

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch (error: unknown) {
    void error;
    recordIpFailedAttempt(clientIp);
    console.info("[auth] check-reset-token outcome=INVALID_TOKEN");
    return NextResponse.json(
      {
        valid: false,
        code: "INVALID_TOKEN",
        error: authCopy.errors.invalidResetToken,
      },
      { status: 400 },
    );
  }

  try {
    const outcome = await executeCheckResetToken(rawBody, clientIp);

    if (outcome.kind === "rate-limited") {
      return NextResponse.json(
        { valid: false, code: outcome.code, error: outcome.message },
        {
          status: outcome.status,
          headers: {
            "Retry-After": String(outcome.retryAfterSeconds),
          },
        },
      );
    }

    if (outcome.kind !== "valid") {
      return NextResponse.json(
        { valid: false, code: outcome.code, error: outcome.message },
        { status: outcome.status },
      );
    }

    return NextResponse.json({ ok: true, valid: true }, { status: 200 });
  } catch (error: unknown) {
    void error;
    console.error("[auth] check-reset-token outcome=INTERNAL_ERROR");
    return NextResponse.json(
      { valid: false, code: "INTERNAL_ERROR", error: authCopy.errors.generic },
      { status: 500 },
    );
  }
}
