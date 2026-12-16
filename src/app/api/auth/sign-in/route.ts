import { NextResponse } from "next/server";
import { authCopy } from "@/content/auth-copy";
import { executeMemberSignIn } from "@/server/auth/sign-in";
import { checkPreBodyRateLimit } from "@/server/security/pre-body-rate-limit";
import { recordIpFailedAttempt } from "@/server/security/rate-limit";
import {
  hasJsonContentType,
  hasValidOrigin,
} from "@/server/security/request-guards";

/**
 * Member email + password sign-in mutation (FR-1, FR-4, FR-8a, FR-8b, FR-9).
 * Issues a multi-device session cookie without exposing member data.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!hasValidOrigin(request) || !hasJsonContentType(request)) {
    console.info("[auth] sign-in outcome=FORBIDDEN");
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
    console.info("[auth] sign-in outcome=VALIDATION_ERROR");
    return NextResponse.json(
      { code: "VALIDATION_ERROR", error: authCopy.errors.generic },
      { status: 400 },
    );
  }

  try {
    const outcome = await executeMemberSignIn(rawBody, clientIp);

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

    const response = NextResponse.json({ ok: true }, { status: outcome.status });
    response.cookies.set(
      outcome.session.cookie.name,
      outcome.session.cookie.value,
      outcome.session.cookie.options,
    );
    return response;
  } catch (error: unknown) {
    void error;
    console.error("[auth] sign-in outcome=INTERNAL_ERROR");
    return NextResponse.json(
      { code: "INTERNAL_ERROR", error: authCopy.errors.generic },
      { status: 500 },
    );
  }
}
