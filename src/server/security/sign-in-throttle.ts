import "server-only";
import { ACCOUNT_FAILURE_LIMIT, ACCOUNT_LOCK_MS, hashRateLimitIdentifier } from "./rate-limit";
import { InMemoryRateLimitStore, checkWindowLimit, recordWindowAttempt } from "./rate-limit-store";

const store = new InMemoryRateLimitStore();
const keyFor = (normalizedEmail: string) => hashRateLimitIdentifier(normalizedEmail);

/** Public responses depend on this store, never on whether a database row exists. */
export function checkSignInThrottle(email: string, nowMs: number) {
  return checkWindowLimit(keyFor(email), { nowMs, maxAttempts: ACCOUNT_FAILURE_LIMIT, store });
}
export function recordSignInFailure(email: string, nowMs: number) {
  return recordWindowAttempt(keyFor(email), { nowMs, maxAttempts: ACCOUNT_FAILURE_LIMIT, windowMs: ACCOUNT_LOCK_MS, blockFromThreshold: true, store });
}
export function clearSignInFailures(email: string): void { store.delete(keyFor(email)); }
export function resetSignInThrottle(): void { store.clear(); }
