import "server-only";

export const IP_RATE_LIMIT_MAX_ATTEMPTS = 20;
export const IP_RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;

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
const defaultStore: RateLimitStore = new InMemoryRateLimitStore();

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

/** Checks whether a client key is currently blocked without incrementing its failure count. */
export function checkIpRateLimit(
  clientIp: string,
  options: {
    nowMs?: number;
    maxAttempts?: number;
    store?: RateLimitStore;
  } = {},
): RateLimitDecision {
  const nowMs = options.nowMs ?? Date.now();
  const maxAttempts = options.maxAttempts ?? IP_RATE_LIMIT_MAX_ATTEMPTS;
  const store = options.store ?? defaultStore;
  const entry = getActiveEntry(store, clientIp, nowMs);

  if (!entry) {
    return {
      allowed: true,
      retryAfterSeconds: 0,
      remainingAttempts: maxAttempts,
    };
  }

  if (entry.count >= maxAttempts) {
    return {
      allowed: false,
      retryAfterSeconds: toRetryAfterSeconds(entry.resetAtMs, nowMs),
      remainingAttempts: 0,
    };
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remainingAttempts: Math.max(0, maxAttempts - entry.count),
  };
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
  const nowMs = options.nowMs ?? Date.now();
  const maxAttempts = options.maxAttempts ?? IP_RATE_LIMIT_MAX_ATTEMPTS;
  const windowMs = options.windowMs ?? IP_RATE_LIMIT_WINDOW_MS;
  const store = options.store ?? defaultStore;
  const existing = getActiveEntry(store, clientIp, nowMs);

  const nextEntry: RateLimitEntry = existing
    ? { count: existing.count + 1, resetAtMs: existing.resetAtMs }
    : { count: 1, resetAtMs: nowMs + windowMs };

  store.set(clientIp, nextEntry);

  const allowed = nextEntry.count < maxAttempts;
  return {
    allowed,
    retryAfterSeconds: allowed ? 0 : toRetryAfterSeconds(nextEntry.resetAtMs, nowMs),
    remainingAttempts: Math.max(0, maxAttempts - nextEntry.count),
  };
}

/** Clears all rate-limit entries in the active store (for isolated tests). */
export function resetIpRateLimitStore(
  store: RateLimitStore = defaultStore,
): void {
  store.clear();
}
