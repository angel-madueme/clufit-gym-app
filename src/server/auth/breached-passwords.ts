import "server-only";
import { createHash } from "node:crypto";
import { normalizePasswordEnds } from "@/validation/auth";

export const PWNED_PASSWORDS_TIMEOUT_MS = 2_000;
const PWNED_PASSWORDS_RANGE_ENDPOINT = "https://api.pwnedpasswords.com/range/";

/**
 * Checks a trimmed password against the HIBP Pwned Passwords k-anonymity range API.
 * Only the first 5 SHA-1 hex characters leave the server.
 * Fails open on network errors or timeouts and logs a warning without any password info.
 */
export async function isPasswordBreached(
  password: string,
  fetchFn: typeof fetch = fetch,
): Promise<boolean> {
  const normalized = normalizePasswordEnds(password);
  const digestHex = createHash("sha1")
    .update(normalized, "utf8")
    .digest("hex")
    .toUpperCase();
  const prefix = digestHex.slice(0, 5);
  const suffix = digestHex.slice(5);

  try {
    const response = await fetchFn(`${PWNED_PASSWORDS_RANGE_ENDPOINT}${prefix}`, {
      method: "GET",
      headers: {
        "Add-Padding": "true",
      },
      signal: AbortSignal.timeout(PWNED_PASSWORDS_TIMEOUT_MS),
    });

    if (!response.ok) {
      console.warn(
        "[auth] pwned-passwords lookup returned non-ok status; failing open",
      );
      return false;
    }

    const body = await response.text();
    for (const rawLine of body.split(/\r?\n/)) {
      const [candidateSuffix, countText] = rawLine.trim().split(":");
      if (!candidateSuffix || !countText) {
        continue;
      }
      const breachCount = Number.parseInt(countText, 10);
      // Padding lines from Add-Padding: true carry count 0 and must never trigger a match.
      if (
        Number.isFinite(breachCount) &&
        breachCount > 0 &&
        candidateSuffix.toUpperCase() === suffix
      ) {
        return true;
      }
    }

    return false;
  } catch (error: unknown) {
    void error;
    console.warn("[auth] pwned-passwords lookup failed or timed out; failing open");
    return false;
  }
}
