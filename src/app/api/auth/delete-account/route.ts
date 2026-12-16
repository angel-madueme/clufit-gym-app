import { NextResponse } from "next/server";
import { authCopy } from "@/content/auth-copy";
import { executeDeleteAccount } from "@/server/auth/delete-account";
import { getCurrentUser } from "@/server/auth/get-current-user";
import {
  buildClearedMemberSessionCookieOptions,
  MEMBER_SESSION_COOKIE_NAME,
} from "@/server/auth/session";
import { getClientIp } from "@/server/security/client-ip";
import { recordIpFailedAttempt } from "@/server/security/rate-limit";
import {
  hasJsonContentType,
  hasValidOrigin,
} from "@/server/security/request-guards";

/**
 * Schedules soft deletion for the signed-in member's login account,
 * revokes all sessions, clears the session cookie, and emails confirmation via after().
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!hasValidOrigin(request) || !hasJsonContentType(request)) {
    console.info("[auth] delete-account outcome=FORBIDDEN");
    return NextResponse.json(
      { code: "FORBIDDEN", error: authCopy.errors.generic },
      { status: 403 },
    );
  }

  const currentUser = await getCurrentUser();
  if (!currentUser) {
    console.info("[auth] delete-account outcome=UNAUTHENTICATED");
    return NextResponse.json(
      { code: "UNAUTHENTICATED", error: authCopy.errors.generic },
      { status: 401 },
    );
  }

  const clientIp = getClientIp(request.headers);

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch (error: unknown) {
    void error;
    recordIpFailedAttempt(clientIp);
    console.info("[auth] delete-account outcome=VALIDATION_ERROR");
    return NextResponse.json(
      { code: "VALIDATION_ERROR", error: authCopy.errors.generic },
      { status: 400 },
    );
  }

  try {
    const outcome = await executeDeleteAccount(
      currentUser.userId,
      rawBody,
      clientIp,
    );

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

    if (
      outcome.kind === "invalid-password" ||
      outcome.kind === "bad-request"
    ) {
      return NextResponse.json(
        { code: outcome.code, error: outcome.message },
        { status: outcome.status },
      );
    }

    const response = NextResponse.json({ ok: true }, { status: 200 });
    response.cookies.set(
      MEMBER_SESSION_COOKIE_NAME,
      "",
      buildClearedMemberSessionCookieOptions(),
    );
    return response;
  } catch (error: unknown) {
    void error;
    console.error("[auth] delete-account outcome=INTERNAL_ERROR");
    return NextResponse.json(
      { code: "INTERNAL_ERROR", error: authCopy.errors.generic },
      { status: 500 },
    );
  }
}
