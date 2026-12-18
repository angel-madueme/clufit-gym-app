import { NextResponse } from "next/server";
import {
  buildClearedGoogleCookieOptions,
  buildGoogleCookieOptions,
  executeGoogleCallback,
  GOOGLE_OAUTH_COOKIE_NAME,
  GOOGLE_PENDING_COOKIE_NAME,
} from "@/server/auth/google";
import { getServerEnv } from "@/server/env";

const CALLBACK_HEADERS = {
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
} as const;

function readCookieValue(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) {
    return undefined;
  }
  for (const part of header.split(";")) {
    const eqIndex = part.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    if (part.slice(0, eqIndex).trim() === name) {
      const raw = part.slice(eqIndex + 1).trim();
      try {
        return decodeURIComponent(raw);
      } catch {
        return raw;
      }
    }
  }
  return undefined;
}

/**
 * Handles Google's OAuth 2.0 callback, exchanges the authorization code over TLS,
 * verifies ID token claims, and either signs in or starts member-number completion.
 * Public endpoint validated by signed state/PKCE cookie and Google's token endpoint.
 */
export async function GET(request: Request): Promise<NextResponse> {
  let appUrl: string | undefined;
  try {
    appUrl = getServerEnv().APP_URL;
  } catch {
    appUrl = undefined;
  }

  const failRedirect = () => {
    const response = appUrl
      ? NextResponse.redirect(
          new URL("/auth?google=error#sign-in", appUrl),
          { status: 302, headers: CALLBACK_HEADERS },
        )
      : new NextResponse(null, {
          status: 302,
          headers: {
            ...CALLBACK_HEADERS,
            Location: "/auth?google=error#sign-in",
          },
        });
    response.cookies.set(
      GOOGLE_OAUTH_COOKIE_NAME,
      "",
      buildClearedGoogleCookieOptions(),
    );
    return response;
  };

  try {
    const url = new URL(request.url);
    const outcome = await executeGoogleCallback({
      code: url.searchParams.get("code"),
      state: url.searchParams.get("state"),
      error: url.searchParams.get("error"),
      oauthCookieRaw: readCookieValue(request, GOOGLE_OAUTH_COOKIE_NAME),
    });

    if (outcome.kind === "failed") {
      console.info(`[auth] google-callback outcome=${outcome.reason}`);
      return failRedirect();
    }

    if (outcome.kind === "signed-in") {
      console.info("[auth] google-callback outcome=SIGNED_IN");
      const response = NextResponse.redirect(new URL("/home", appUrl), {
        status: 302,
        headers: CALLBACK_HEADERS,
      });
      response.cookies.set(
        GOOGLE_OAUTH_COOKIE_NAME,
        "",
        buildClearedGoogleCookieOptions(),
      );
      response.cookies.set(
        outcome.session.cookie.name,
        outcome.session.cookie.value,
        outcome.session.cookie.options,
      );
      return response;
    }

    console.info("[auth] google-callback outcome=NEEDS_COMPLETION");
    const response = NextResponse.redirect(
      new URL("/auth#complete-sign-up", appUrl),
      { status: 302, headers: CALLBACK_HEADERS },
    );
    response.cookies.set(
      GOOGLE_OAUTH_COOKIE_NAME,
      "",
      buildClearedGoogleCookieOptions(),
    );
    response.cookies.set(
      GOOGLE_PENDING_COOKIE_NAME,
      outcome.pendingCookieValue,
      buildGoogleCookieOptions(
        outcome.pendingCookieMaxAgeSeconds,
        outcome.pendingCookieExpires,
      ),
    );
    return response;
  } catch (error: unknown) {
    void error;
    console.error("[auth] google-callback outcome=INTERNAL_ERROR");
    return failRedirect();
  }
}
