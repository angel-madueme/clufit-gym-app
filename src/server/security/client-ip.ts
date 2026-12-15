import "server-only";
import { getServerEnv } from "@/server/env";

export const UNKNOWN_CLIENT_IP = "unknown";

/**
 * Extracts the client IP from the host's configured trusted header.
 * The hosting decision (Q-3) sets TRUSTED_IP_HEADER and its proxy overwrite guarantee.
 * When TRUSTED_IP_HEADER is unset, forwarded headers are never trusted and every request
 * shares the "unknown" rate-limit bucket.
 */
export function getClientIp(
  headers: Pick<Headers, "get">,
  options?: { trustedHeaderName?: string | undefined },
): string {
  const trustedHeaderName = options
    ? options.trustedHeaderName
    : getServerEnv().TRUSTED_IP_HEADER;

  if (!trustedHeaderName) {
    return UNKNOWN_CLIENT_IP;
  }

  const rawValue = headers.get(trustedHeaderName);
  if (!rawValue) {
    return UNKNOWN_CLIENT_IP;
  }

  const firstAddress = rawValue.split(",")[0]?.trim() ?? "";
  if (firstAddress.length === 0 || firstAddress.length > 64) {
    return UNKNOWN_CLIENT_IP;
  }

  return firstAddress;
}
