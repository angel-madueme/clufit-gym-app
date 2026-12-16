// no database
import { describe, expect, it } from "vitest";
import { InMemoryRateLimitStore } from "@/server/security/rate-limit-store";
import { reservePasswordResetEmail, resetPasswordResetEmailStore } from "@/server/security/rate-limit";

describe("Bounded reservations", () => {
  it("reserves a reset allowance before asynchronous work and releases failed work", () => {
    resetPasswordResetEmailStore();
    const first = reservePasswordResetEmail("member@example.test", { nowMs: 1000 });
    expect(first.decision.allowed).toBe(true);
    expect(reservePasswordResetEmail("member@example.test", { nowMs: 1000 }).decision.allowed).toBe(false);
    first.release();
    const next = reservePasswordResetEmail("member@example.test", { nowMs: 1000 });
    expect(next.decision.allowed).toBe(true);
    next.commit();
    next.release();
    expect(reservePasswordResetEmail("member@example.test", { nowMs: 1000 }).decision.allowed).toBe(false);
    resetPasswordResetEmailStore();
  });

  it("does not evict active limits at capacity and opportunistically removes expired keys", () => {
    const store = new InMemoryRateLimitStore(2, 1);
    store.set("first", { count: 1, resetAtMs: 2000 });
    store.set("second", { count: 1, resetAtMs: 2000 });
    expect(store.capacityDecision("third", 1000)?.allowed).toBe(false);
    expect(store.get("first")?.count).toBe(1);
    expect(store.capacityDecision("third", 2001)).toBeUndefined();
    store.set("third", { count: 1, resetAtMs: 3000 });
    expect(store.size).toBeLessThanOrEqual(2);
  });
  it("bounds expired-entry cleanup work to the configured batch", () => {
    const store=new InMemoryRateLimitStore(20,2);
    for(let entry=0;entry<20;entry++) store.set(String(entry),{count:1,resetAtMs:1000});
    expect(store.capacityDecision("new",1001)).toBeUndefined();
    expect(store.size).toBe(18);
  });

});
