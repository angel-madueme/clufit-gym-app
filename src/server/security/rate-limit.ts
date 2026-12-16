import "server-only";
import { createHash } from "node:crypto";
import { InMemoryRateLimitStore, checkWindowLimit, recordWindowAttempt, reserveWindows, type RateLimitStore } from "./rate-limit-store";
export type { RateLimitDecision, RateLimitStore } from "./rate-limit-store";
import type { RateLimitDecision } from "./rate-limit-store";

export const IP_RATE_LIMIT_MAX_ATTEMPTS = 20;
export const IP_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export const CODE_ISSUANCE_MAX_PER_HOUR = 5;
export const CODE_ISSUANCE_WINDOW_MS = 60 * 60 * 1000;

export const PASSWORD_RESET_MAX_PER_HOUR = 3;
export const PASSWORD_RESET_HOUR_WINDOW_MS = 60 * 60 * 1000;
export const PASSWORD_RESET_COOLDOWN_MAX = 1;
export const PASSWORD_RESET_COOLDOWN_MS = 60 * 1000;

// Note: in-memory counts are local to one server process and reset on restart.
const defaultIpStore: RateLimitStore = new InMemoryRateLimitStore();
const defaultCodeIssuanceStore: RateLimitStore = new InMemoryRateLimitStore();
const defaultPasswordResetHourStore: RateLimitStore = new InMemoryRateLimitStore();
const defaultPasswordResetCooldownStore: RateLimitStore = new InMemoryRateLimitStore();

/** Checks whether a client IP is currently blocked without incrementing its failure count. */
export function checkIpRateLimit(
  clientIp: string,
  options: {
    nowMs?: number;
    maxAttempts?: number;
    store?: RateLimitStore;
  } = {},
): RateLimitDecision {
  return checkWindowLimit(clientIp, {
    nowMs: options.nowMs ?? Date.now(),
    maxAttempts: options.maxAttempts ?? IP_RATE_LIMIT_MAX_ATTEMPTS,
    store: options.store ?? defaultIpStore,
  });
}

/** Records one failed attempt for the client IP window. */
export function recordIpFailedAttempt(
  clientIp: string,
  options: {
    nowMs?: number;
    maxAttempts?: number;
    windowMs?: number;
    store?: RateLimitStore;
  } = {},
): RateLimitDecision {
  return recordWindowAttempt(clientIp, {
    nowMs: options.nowMs ?? Date.now(),
    maxAttempts: options.maxAttempts ?? IP_RATE_LIMIT_MAX_ATTEMPTS,
    windowMs: options.windowMs ?? IP_RATE_LIMIT_WINDOW_MS,
    store: options.store ?? defaultIpStore,
  });
}

/** Clears IP rate-limit entries in the active store (for isolated tests). */
export function resetIpRateLimitStore(
  store: RateLimitStore = defaultIpStore,
): void {
  store.clear();
}

/** Clears account code-issuance rate-limit entries in the active store (for isolated tests). */
export function resetAccountCodeIssuanceStore(
  store: RateLimitStore = defaultCodeIssuanceStore,
): void {
  store.clear();
}

/** Clears per-email password-reset rate-limit entries in the active stores (for isolated tests). */
export function resetPasswordResetEmailStore(
  hourStore: RateLimitStore = defaultPasswordResetHourStore,
  cooldownStore: RateLimitStore = defaultPasswordResetCooldownStore,
): void {
  hourStore.clear();
  cooldownStore.clear();
}

export const ACCOUNT_FAILURE_LIMIT = 5;
export const ACCOUNT_LOCK_MS = 60 * 60 * 1000;

export function hashRateLimitIdentifier(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function reserveAccountCodeIssuance(userId: string, nowMs: number) {
  return reserveWindows([{ key: "code-issuance:" + userId, options: { nowMs, maxAttempts: CODE_ISSUANCE_MAX_PER_HOUR, windowMs: CODE_ISSUANCE_WINDOW_MS, store: defaultCodeIssuanceStore } }]);
}

export function reservePasswordResetEmail(email: string, options: { nowMs?: number } = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const key = "password-reset:" + hashRateLimitIdentifier(email);
  return reserveWindows([
    { key, options: { nowMs, maxAttempts: PASSWORD_RESET_COOLDOWN_MAX, windowMs: PASSWORD_RESET_COOLDOWN_MS, store: defaultPasswordResetCooldownStore } },
    { key, options: { nowMs, maxAttempts: PASSWORD_RESET_MAX_PER_HOUR, windowMs: PASSWORD_RESET_HOUR_WINDOW_MS, store: defaultPasswordResetHourStore } },
  ]);
}
