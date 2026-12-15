import { NextResponse } from "next/server";
import { authCopy } from "@/content/auth-copy";
import { executeMemberSignUp } from "@/server/auth/sign-up";
import { getServerEnv } from "@/server/env";
import { getClientIp } from "@/server/security/client-ip";
import {
  checkIpRateLimit,
  recordIpFailedAttempt,
} from "@/server/security/rate-limit";

function hasValidOrigin(request: Request): boolean {
  const originHeader = request.headers.get("origin");
  if (!originHeader) {
    return false;
  }
  try {
    return new URL(originHeader).origin === new URL(getServerEnv().APP_URL).origin;
  } catch (error: unknown) {
    void error;
    return false;
  }
}

function hasJsonContentType(request: Request): boolean {
  const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";
  return contentType.includes("application/json");
}

/**
 * Member account sign-up mutation (FR-1, FR-2, FR-4, FR-7, FR-8a, FR-8b, FR-9).
 * Public endpoint protected by Origin/JSON checks, IP limits, membership matching,
 * and member-number attempt throttling.
 */
export async function POST(request: Request): Promise<NextResponse> {
  if (!hasValidOrigin(request) || !hasJsonContentType(request)) {
    return NextResponse.json(
      { error: authCopy.errors.signUpRefusal },
      { status: 403 },
    );
  }

  const clientIp = getClientIp(request.headers);
  const ipDecision = checkIpRateLimit(clientIp);
  if (!ipDecision.allowed) {
    return NextResponse.json(
      { error: authCopy.errors.rateLimited },
      {
        status: 429,
        headers: {
          "Retry-After": String(ipDecision.retryAfterSeconds),
        },
      },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch (error: unknown) {
    void error;
    recordIpFailedAttempt(clientIp);
    return NextResponse.json(
      { error: authCopy.errors.signUpRefusal },
      { status: 400 },
    );
  }

  const outcome = await executeMemberSignUp(rawBody, clientIp);

  if (outcome.kind === "rate-limited") {
    return NextResponse.json(
      { error: outcome.message },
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
      { error: outcome.message },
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
}
