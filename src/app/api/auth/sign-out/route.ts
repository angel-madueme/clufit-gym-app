import { NextResponse } from "next/server";
import { authCopy } from "@/content/auth-copy";
import {
  buildClearedMemberSessionCookieOptions,
  MEMBER_SESSION_COOKIE_NAME,
  revokeCurrentMemberSession,
} from "@/server/auth/session";
import { hasValidOrigin } from "@/server/security/request-guards";

/**
 * Revokes only the current device session and clears its cookie (FR-4, FR-9).
 * Other devices remain signed in; safe to invoke repeatedly.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!hasValidOrigin(request)) {
    console.info("[auth] sign-out outcome=FORBIDDEN");
    return NextResponse.json(
      { code: "FORBIDDEN", error: authCopy.errors.generic },
      { status: 403 },
    );
  }

  try {
    await revokeCurrentMemberSession();
    console.info("[auth] sign-out outcome=OK");

    const response = NextResponse.json({ ok: true }, { status: 200 });
    response.cookies.set(
      MEMBER_SESSION_COOKIE_NAME,
      "",
      buildClearedMemberSessionCookieOptions(),
    );
    return response;
  } catch (error: unknown) {
    void error;
    console.error("[auth] sign-out outcome=INTERNAL_ERROR");
    return NextResponse.json(
      { code: "INTERNAL_ERROR", error: authCopy.errors.generic },
      { status: 500 },
    );
  }
}
