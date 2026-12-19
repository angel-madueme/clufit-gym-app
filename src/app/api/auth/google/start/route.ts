import { NextResponse } from "next/server";
import {
  buildGoogleCookieOptions,
  generateGoogleOAuthStartParams,
  GOOGLE_OAUTH_COOKIE_NAME,
  GOOGLE_OAUTH_TTL_SECONDS,
} from "@/server/auth/google";
import { getServerEnv } from "@/server/env";
import { checkPreBodyRateLimit } from "@/server/security/pre-body-rate-limit";
import { recordIpFailedAttempt } from "@/server/security/rate-limit";

const START_HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
} as const;

/**
 * Initiates the Google OAuth 2.0 authorization code + PKCE flow.
 * Public endpoint protected by per-IP rate limiting; ignores any browser return URL.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const guard = checkPreBodyRateLimit(request);
  if (guard.response) {
    return guard.response;
  }
  recordIpFailedAttempt(guard.clientIp);

  let appUrl: string | undefined;
  try {
    const env = getServerEnv();
    appUrl = env.APP_URL;
    if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
      console.info("[auth] google-start outcome=NOT_CONFIGURED");
      return NextResponse.redirect(
        new URL("/auth?google=error#sign-in", env.APP_URL),
        { status: 302, headers: START_HEADERS },
      );
    }

    const { authorizationUrl, cookieValue, cookieExpires } =
      generateGoogleOAuthStartParams(
        env.GOOGLE_CLIENT_ID,
        env.APP_URL,
        env.SESSION_SECRET,
      );

    console.info("[auth] google-start outcome=REDIRECT");
    const response = NextResponse.redirect(authorizationUrl, {
      status: 302,
      headers: START_HEADERS,
    });
    response.cookies.set(
      GOOGLE_OAUTH_COOKIE_NAME,
      cookieValue,
      buildGoogleCookieOptions(GOOGLE_OAUTH_TTL_SECONDS, cookieExpires),
    );
    return response;
  } catch (error: unknown) {
    void error;
    console.error("[auth] google-start outcome=INTERNAL_ERROR");
    if (appUrl) {
      return NextResponse.redirect(new URL("/auth?google=error#sign-in", appUrl), {
        status: 302,
        headers: START_HEADERS,
      });
    }
    return new NextResponse(null, {
      status: 302,
      headers: { ...START_HEADERS, Location: "/auth?google=error#sign-in" },
    });
  }
}
