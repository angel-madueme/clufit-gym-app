import { NextResponse } from "next/server";
import { authCopy } from "@/content/auth-copy";
import { executeRequestVerificationCode } from "@/server/auth/verify-email";
import { getClientIp } from "@/server/security/client-ip";
import {
  hasJsonContentType,
  hasValidOrigin,
} from "@/server/security/request-guards";

/**
 * Ensures an unverified member has an active 6-digit verification code when opening the pop-up (FR-2, FR-7, FR-9).
 * Idempotent: returns the stored resend time without sending mail when an unexpired, unused code exists.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!hasValidOrigin(request) || !hasJsonContentType(request)) {
    console.info("[auth] request-code outcome=FORBIDDEN attempts=0");
    return NextResponse.json(
      { code: "FORBIDDEN", error: authCopy.errors.generic },
      { status: 403 },
    );
  }

  try {
    const clientIp = getClientIp(request.headers);
    const outcome = await executeRequestVerificationCode(clientIp);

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
    console.error("[auth] request-code outcome=INTERNAL_ERROR attempts=0");
    return NextResponse.json(
      { code: "INTERNAL_ERROR", error: authCopy.errors.generic },
      { status: 500 },
    );
  }
}
