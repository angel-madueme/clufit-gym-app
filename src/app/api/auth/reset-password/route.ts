import { NextResponse } from "next/server";
import { authCopy } from "@/content/auth-copy";
import { executeResetPassword } from "@/server/auth/reset-password";
import {
  buildClearedMemberSessionCookieOptions,
  MEMBER_SESSION_COOKIE_NAME,
} from "@/server/auth/session";
import { checkPreBodyRateLimit } from "@/server/security/pre-body-rate-limit";
import { recordIpFailedAttempt } from "@/server/security/rate-limit";
import {
  hasJsonContentType,
  hasValidOrigin,
} from "@/server/security/request-guards";

/**
 * Completes password reset, revokes all sessions, clears sign-in locks,
 * clears the session cookie, and sends a security alert email via after().
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!hasValidOrigin(request) || !hasJsonContentType(request)) {
    console.info("[auth] reset-password outcome=FORBIDDEN");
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
    console.info("[auth] reset-password outcome=VALIDATION_ERROR");
    return NextResponse.json(
      { code: "VALIDATION_ERROR", error: authCopy.errors.generic },
      { status: 400 },
    );
  }

  try {
    const outcome = await executeResetPassword(rawBody, clientIp);

    if (outcome.kind === "rate-limited") {
      return NextResponse.json(
        { code: outcome.code, error: outcome.message },
        {
          status: outcome.status,
          headers: {
            "Retry-After": String(outcome.retryAfterSeconds),
          },
        },
      );
    }

    if (outcome.kind !== "success") {
      return NextResponse.json(
        { code: outcome.code, error: outcome.message },
        { status: outcome.status },
      );
    }

    const response = NextResponse.json(
      { ok: true, code: "SUCCESS" },
      { status: 200 },
    );
    response.cookies.set(
      MEMBER_SESSION_COOKIE_NAME,
      "",
      buildClearedMemberSessionCookieOptions(),
    );
    return response;
  } catch (error: unknown) {
    void error;
    console.error("[auth] reset-password outcome=INTERNAL_ERROR");
    return NextResponse.json(
      { code: "INTERNAL_ERROR", error: authCopy.errors.generic },
      { status: 500 },
    );
  }
}
