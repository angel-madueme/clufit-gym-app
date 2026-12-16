import "server-only";
import { NextResponse } from "next/server";
import { authCopy } from "@/content/auth-copy";
import { getClientIp } from "./client-ip";
import { checkIpRateLimit } from "./rate-limit";

/** Reject blocked IPs before allocating or parsing a request body. */
export function checkPreBodyRateLimit(request: Request):
  | { clientIp: string; response?: never }
  | { response: NextResponse; clientIp?: never } {
  try {
    const clientIp = getClientIp(request.headers);
    const decision = checkIpRateLimit(clientIp);
    if (decision.allowed) return { clientIp };
    return { response: NextResponse.json(
      { code: "RATE_LIMITED", error: authCopy.errors.rateLimited },
      { status: 429, headers: { "Retry-After": String(decision.retryAfterSeconds) } },
    ) };
  } catch {
    return { response: NextResponse.json(
      { code: "INTERNAL_ERROR", error: authCopy.errors.generic }, { status: 500 },
    ) };
  }
}
