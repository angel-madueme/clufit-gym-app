import "server-only";

export const IP_RATE_LIMIT_MAX_ATTEMPTS = 20;
export const IP_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

export const CODE_ISSUANCE_MAX_PER_HOUR = 5;
export const CODE_ISSUANCE_WINDOW_MS = 60 * 60 * 1000;

export const PASSWORD_RESET_MAX_PER_HOUR = 3;
export const PASSWORD_RESET_HOUR_WINDOW_MS = 60 * 60 * 1000;
export const PASSWORD_RESET_COOLDOWN_MAX = 1;
export const PASSWORD_RESET_COOLDOWN_MS = 60 * 1000;

export interface RateLimitEntry {
  count: number;
  resetAtMs: number;
}

export interface RateLimitDecision {
  allowed: boolean;
  retryAfterSeconds: number;
  remainingAttempts: number;
}

/**
 * Minimal store contract so the process-local Map can be replaced with Redis
 * or another shared store once hosting (Q-3) is finalized.
 */
export interface RateLimitStore {
  get(key: string): RateLimitEntry | undefined;
  set(key: string, entry: RateLimitEntry): void;
  delete(key: string): void;
  clear(): void;
}

class InMemoryRateLimitStore implements RateLimitStore {
  private readonly entries = new Map<string, RateLimitEntry>();

  get(key: string): RateLimitEntry | undefined {
    return this.entries.get(key);
  }

  set(key: string, entry: RateLimitEntry): void {
    this.entries.set(key, entry);
  }

  delete(key: string): void {
    this.entries.delete(key);
  }

  clear(): void {
    this.entries.clear();
  }
}

// Note: in-memory counts are local to one server process and reset on restart.
const defaultIpStore: RateLimitStore = new InMemoryRateLimitStore();
const defaultCodeIssuanceStore: RateLimitStore = new InMemoryRateLimitStore();
const defaultPasswordResetHourStore: RateLimitStore = new InMemoryRateLimitStore();
const defaultPasswordResetCooldownStore: RateLimitStore = new InMemoryRateLimitStore();

function toRetryAfterSeconds(resetAtMs: number, nowMs: number): number {
  return Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
}

function getActiveEntry(
  store: RateLimitStore,
  key: string,
  nowMs: number,
): RateLimitEntry | undefined {
  const entry = store.get(key);
  if (!entry) {
    return undefined;
  }
  if (nowMs >= entry.resetAtMs) {
    store.delete(key);
    return undefined;
  }
  return entry;
}

function checkWindowLimit(
  key: string,
  options: {
    nowMs: number;
    maxAttempts: number;
    store: RateLimitStore;
  },
): RateLimitDecision {
  const entry = getActiveEntry(options.store, key, options.nowMs);

  if (!entry) {
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remainingAttempts: options.maxAttempts,
    };
  }

  if (entry.count >= options.maxAttempts) {
    return {
      allowed: false,
      retryAfterSeconds: toRetryAfterSeconds(entry.resetAtMs, options.nowMs),
      remainingAttempts: 0,
    };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, options.maxAttempts - entry.count),
  };
}

function recordWindowAttempt(
  key: string,
  options: {
    nowMs: number;
    maxAttempts: number;
    windowMs: number;
    store: RateLimitStore;
  },
): RateLimitDecision {
  const existing = getActiveEntry(options.store, key, options.nowMs);

  const nextEntry: RateLimitEntry = existing
    ? { count: existing.count + 1, resetAtMs: existing.resetAtMs }
    : { count: 1, resetAtMs: options.nowMs + options.windowMs };

  options.store.set(key, nextEntry);

  const allowed = nextEntry.count < options.maxAttempts;
  return {
    allowed,
    retryAfterSeconds: allowed
      ? 0
      : toRetryAfterSeconds(nextEntry.resetAtMs, options.nowMs),
    remainingAttempts: Math.max(0, options.maxAttempts - nextEntry.count),
  };
}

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

/** Checks whether an account has reached the hourly cap of 5 verification codes. */
export function checkAccountCodeIssuanceLimit(
  userId: string,
  options: {
    nowMs?: number;
    maxCodes?: number;
    store?: RateLimitStore;
  } = {},
): RateLimitDecision {
  return checkWindowLimit(`code-issuance:${userId}`, {
    nowMs: options.nowMs ?? Date.now(),
    maxAttempts: options.maxCodes ?? CODE_ISSUANCE_MAX_PER_HOUR,
    store: options.store ?? defaultCodeIssuanceStore,
  });
}

/** Records one verification code issued for the account in the rolling 1-hour window. */
export function recordAccountCodeIssued(
  userId: string,
  options: {
    nowMs?: number;
    maxCodes?: number;
    windowMs?: number;
    store?: RateLimitStore;
  } = {},
): RateLimitDecision {
  return recordWindowAttempt(`code-issuance:${userId}`, {
    nowMs: options.nowMs ?? Date.now(),
    maxAttempts: options.maxCodes ?? CODE_ISSUANCE_MAX_PER_HOUR,
    windowMs: options.windowMs ?? CODE_ISSUANCE_WINDOW_MS,
    store: options.store ?? defaultCodeIssuanceStore,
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

/**
 * Checks whether a password-reset email may be sent to this normalized email address
 * (at most 1 per 60 seconds and 3 per hour).
 */
export function checkPasswordResetEmailLimit(
  email: string,
  options: {
    nowMs?: number;
    hourStore?: RateLimitStore;
    cooldownStore?: RateLimitStore;
  } = {},
): RateLimitDecision {
  const nowMs = options.nowMs ?? Date.now();
  const key = `password-reset:${email}`;
  const cooldown = checkWindowLimit(key, {
    nowMs,
    maxAttempts: PASSWORD_RESET_COOLDOWN_MAX,
    store: options.cooldownStore ?? defaultPasswordResetCooldownStore,
  });
  if (!cooldown.allowed) {
    return cooldown;
  }
  return checkWindowLimit(key, {
    nowMs,
    maxAttempts: PASSWORD_RESET_MAX_PER_HOUR,
    store: options.hourStore ?? defaultPasswordResetHourStore,
  });
}

/** Records one sent password-reset email against both 60-second and 1-hour windows. */
export function recordPasswordResetEmailSent(
  email: string,
  options: {
    nowMs?: number;
    hourStore?: RateLimitStore;
    cooldownStore?: RateLimitStore;
  } = {},
): void {
  const nowMs = options.nowMs ?? Date.now();
  const key = `password-reset:${email}`;
  recordWindowAttempt(key, {
    nowMs,
    maxAttempts: PASSWORD_RESET_COOLDOWN_MAX,
    windowMs: PASSWORD_RESET_COOLDOWN_MS,
    store: options.cooldownStore ?? defaultPasswordResetCooldownStore,
  });
  recordWindowAttempt(key, {
    nowMs,
    maxAttempts: PASSWORD_RESET_MAX_PER_HOUR,
    windowMs: PASSWORD_RESET_HOUR_WINDOW_MS,
    store: options.hourStore ?? defaultPasswordResetHourStore,
  });
}

/** Clears per-email password-reset rate-limit entries in the active stores (for isolated tests). */
export function resetPasswordResetEmailStore(
  hourStore: RateLimitStore = defaultPasswordResetHourStore,
  cooldownStore: RateLimitStore = defaultPasswordResetCooldownStore,
): void {
  hourStore.clear();
  cooldownStore.clear();
}
