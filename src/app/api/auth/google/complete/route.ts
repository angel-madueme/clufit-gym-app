import { NextResponse } from "next/server";
import { authCopy } from "@/content/auth-copy";
import {
  buildClearedGoogleCookieOptions,
  GOOGLE_PENDING_COOKIE_NAME,
} from "@/server/auth/google";
import { executeGoogleCompleteSignUp } from "@/server/auth/google-complete";
import { checkPreBodyRateLimit } from "@/server/security/pre-body-rate-limit";
import { recordIpFailedAttempt } from "@/server/security/rate-limit";
import {
  hasJsonContentType,
  hasValidOrigin,
} from "@/server/security/request-guards";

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
 * Completes a first-time Google sign-up by matching the 6-digit member number
 * against the verified Google email in the signed pending cookie.
 */
export async function POST(request: Request): Promise<NextResponse> {
  try {
    if (!hasValidOrigin(request) || !hasJsonContentType(request)) {
      return NextResponse.json(
        { code: "FORBIDDEN", error: authCopy.errors.generic },
        { status: 403 },
      );
    }

    const guard = checkPreBodyRateLimit(request);
    if (guard.response) {
      return guard.response;
    }
    const { clientIp } = guard;

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch (error: unknown) {
      void error;
      recordIpFailedAttempt(clientIp);
      return NextResponse.json(
        { code: "VALIDATION_ERROR", error: authCopy.errors.generic },
        { status: 400 },
      );
    }

    const outcome = await executeGoogleCompleteSignUp(
      rawBody,
      readCookieValue(request, GOOGLE_PENDING_COOKIE_NAME),
      clientIp,
    );

    if (outcome.kind === "rate-limited") {
      return NextResponse.json(
        { code: outcome.code, error: outcome.message },
        {
          status: outcome.status,
          headers: { "Retry-After": String(outcome.retryAfterSeconds) },
        },
      );
    }

    if (outcome.kind !== "success") {
      console.info(`[auth] google-complete outcome=${outcome.code}`);
      return NextResponse.json(
        { code: outcome.code, error: outcome.message },
        { status: outcome.status },
      );
    }

    console.info("[auth] google-complete outcome=CREATED");
    const response = NextResponse.json({ ok: true }, { status: 201 });
    response.cookies.set(
      GOOGLE_PENDING_COOKIE_NAME,
      "",
      buildClearedGoogleCookieOptions(),
    );
    response.cookies.set(
      outcome.session.cookie.name,
      outcome.session.cookie.value,
      outcome.session.cookie.options,
    );
    return response;
  } catch {
    console.error("[auth] google-complete outcome=INTERNAL_ERROR");
    return NextResponse.json({ code: "INTERNAL_ERROR", error: authCopy.errors.generic }, { status: 500 });
  }
}
