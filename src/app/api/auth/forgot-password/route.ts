import { NextResponse } from "next/server";
import { authCopy } from "@/content/auth-copy";
import { executeForgotPassword } from "@/server/auth/reset-password";
import { checkPreBodyRateLimit } from "@/server/security/pre-body-rate-limit";
import { recordIpFailedAttempt } from "@/server/security/rate-limit";
import {
  hasJsonContentType,
  hasValidOrigin,
} from "@/server/security/request-guards";

/**
 * Accepts a forgot-password request and dispatches any reset email in after()
 * without revealing whether an account exists (FR-7, FR-8b, FR-9).
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!hasValidOrigin(request) || !hasJsonContentType(request)) {
    console.info("[auth] forgot-password outcome=FORBIDDEN");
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
    console.info("[auth] forgot-password outcome=VALIDATION_ERROR");
    return NextResponse.json(
      { code: "VALIDATION_ERROR", error: authCopy.errors.generic },
      { status: 400 },
    );
  }

  try {
    const outcome = await executeForgotPassword(rawBody, clientIp);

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

    if (outcome.kind === "validation-error") {
      return NextResponse.json(
        { code: outcome.code, error: outcome.message },
        { status: outcome.status },
      );
    }

    return NextResponse.json(
      { ok: true, message: outcome.message },
      { status: 200 },
    );
  } catch (error: unknown) {
    void error;
    console.error("[auth] forgot-password outcome=INTERNAL_ERROR");
    return NextResponse.json(
      { code: "INTERNAL_ERROR", error: authCopy.errors.generic },
      { status: 500 },
    );
  }
}
