import "server-only";

export const RATE_LIMIT_MAX_ENTRIES = 10_000;
export const RATE_LIMIT_CLEANUP_BATCH = 64;

export interface RateLimitEntry { count: number; resetAtMs: number }
export interface RateLimitDecision { allowed: boolean; retryAfterSeconds: number; remainingAttempts: number }
export interface RateLimitStore {
  get(key: string): RateLimitEntry | undefined;
  set(key: string, entry: RateLimitEntry): void;
  delete(key: string): void;
  clear(): void;
  capacityDecision?(key: string, nowMs: number): RateLimitDecision | undefined;
}

/** Never evict a live limit to admit a new identifier: saturation fails closed. */
export class InMemoryRateLimitStore implements RateLimitStore {
  private readonly entries = new Map<string, RateLimitEntry>();
  private cursor: MapIterator<[string, RateLimitEntry]> | undefined;

  constructor(private readonly maximum = RATE_LIMIT_MAX_ENTRIES, private readonly batch = RATE_LIMIT_CLEANUP_BATCH) {}
  get size(): number { return this.entries.size; }
  get(key: string): RateLimitEntry | undefined { return this.entries.get(key); }
  set(key: string, entry: RateLimitEntry): void {
    if (!this.entries.has(key) && this.entries.size >= this.maximum) throw new Error("Rate limit capacity exhausted");
    this.entries.set(key, entry);
  }
  delete(key: string): void { this.entries.delete(key); }
  clear(): void { this.entries.clear(); this.cursor = undefined; }
  capacityDecision(key: string, nowMs: number): RateLimitDecision | undefined {
    this.cursor ??= this.entries.entries();
    for (let checked = 0; checked < this.batch; checked += 1) {
      const next = this.cursor.next();
      if (next.done) { this.cursor = undefined; break; }
      if (next.value[1].resetAtMs <= nowMs) this.entries.delete(next.value[0]);
    }
    if (!this.entries.has(key) && this.entries.size >= this.maximum) {
      return { allowed: false, retryAfterSeconds: 1, remainingAttempts: 0 };
    }
  }
}

export interface WindowOptions {
  nowMs: number;
  maxAttempts: number;
  store: RateLimitStore;
}
export const retrySeconds = (until: number, now: number): number => Math.max(1, Math.ceil((until - now) / 1000));

function active(store: RateLimitStore, key: string, now: number): RateLimitEntry | undefined {
  const entry = store.get(key);
  if (entry && entry.resetAtMs <= now) { store.delete(key); return undefined; }
  return entry;
}

export function checkWindowLimit(key: string, options: WindowOptions): RateLimitDecision {
  const capacity = options.store.capacityDecision?.(key, options.nowMs);
  if (capacity) return capacity;
  const entry = active(options.store, key, options.nowMs);
  const allowed = !entry || entry.count < options.maxAttempts;
  return {
    allowed,
    retryAfterSeconds: allowed ? 0 : retrySeconds(entry!.resetAtMs, options.nowMs),
    remainingAttempts: Math.max(0, options.maxAttempts - (entry?.count ?? 0)),
  };
}

export function recordWindowAttempt(key: string, options: WindowOptions & { windowMs: number; blockFromThreshold?: boolean }): RateLimitDecision {
  const decision = checkWindowLimit(key, options);
  if (!decision.allowed) return decision;
  const previous = active(options.store, key, options.nowMs);
  const count = (previous?.count ?? 0) + 1;
  const resetAtMs = options.blockFromThreshold && count === options.maxAttempts
    ? options.nowMs + options.windowMs
    : previous?.resetAtMs ?? options.nowMs + options.windowMs;
  options.store.set(key, { count, resetAtMs });
  return { allowed: count < options.maxAttempts, retryAfterSeconds: count < options.maxAttempts ? 0 : retrySeconds(resetAtMs, options.nowMs), remainingAttempts: Math.max(0, options.maxAttempts - count) };
}

export interface RateLimitReservation {
  decision: RateLimitDecision;
  commit(): void;
  release(): void;
}

/** All checks and reservations finish synchronously before a caller can await. */
export function reserveWindows(windows: Array<{ key: string; options: WindowOptions & { windowMs: number } }>): RateLimitReservation {
  for (const { key, options } of windows) {
    const decision = checkWindowLimit(key, options);
    if (!decision.allowed) return { decision, commit() {}, release() {} };
  }
  const reserved = windows.map(({ key, options }) => {
    recordWindowAttempt(key, options);
    return { key, store: options.store, resetAtMs: options.store.get(key)!.resetAtMs };
  });
  let settled = false;
  return {
    decision: { allowed: true, retryAfterSeconds: 0, remainingAttempts: 0 },
    commit() { settled = true; },
    release() {
      if (settled) return;
      settled = true;
      for (const { key, store, resetAtMs } of reserved) {
        const entry = store.get(key);
        if (!entry || entry.resetAtMs !== resetAtMs) continue;
        if (entry.count <= 1) store.delete(key);
        else store.set(key, { ...entry, count: entry.count - 1 });
      }
    },
  };
}
