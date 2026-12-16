import { NextResponse } from "next/server";
import { authCopy } from "@/content/auth-copy";
import { executeResendVerificationCode } from "@/server/auth/verify-email";
import { getClientIp } from "@/server/security/client-ip";
import {
  hasJsonContentType,
  hasValidOrigin,
} from "@/server/security/request-guards";

/**
 * Replaces the signed-in unverified member's verification code and dispatches a fresh email (FR-2, FR-7, FR-9).
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!hasValidOrigin(request) || !hasJsonContentType(request)) {
    return NextResponse.json(
      { code: "FORBIDDEN", error: authCopy.errors.generic },
      { status: 403 },
    );
  }

  try {
    const clientIp = getClientIp(request.headers);
    const outcome = await executeResendVerificationCode(clientIp);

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

    if (outcome.kind === "unauthenticated") {
      return NextResponse.json(
        { code: outcome.code, error: outcome.message },
        { status: outcome.status },
      );
    }

    if (outcome.kind === "already-verified") {
      return NextResponse.json(
        { ok: true, alreadyVerified: true },
        { status: 200 },
      );
    }

    return NextResponse.json(
      { ok: true, resendAfter: outcome.resendAfter },
      { status: 200 },
    );
  } catch (error: unknown) {
    void error;
    console.error("[auth] resend-code failed code=INTERNAL_ERROR");
    return NextResponse.json(
      { code: "INTERNAL_ERROR", error: authCopy.errors.generic },
      { status: 500 },
    );
  }
}
