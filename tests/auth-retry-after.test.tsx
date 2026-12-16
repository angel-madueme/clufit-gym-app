// no database
import { act, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProviders } from "@/app/auth/providers";
import { AuthScreen } from "@/app/auth/screen";
import { retryAfterDeadline, useRetryAfter } from "@/app/auth/use-retry-after";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-15T12:00:00Z"));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Retry-After cooldown", () => {
  it("accepts seconds and HTTP dates, and safely handles missing or invalid headers", () => {
    const now = Date.now();
    expect(retryAfterDeadline("60", now)).toBe(now + 60_000);
    expect(retryAfterDeadline(new Date(now + 60_000).toUTCString(), now)).toBe(now + 60_000);
    for (const value of [null, "", "invalid"]) expect(retryAfterDeadline(value, now)).toBe(now + 1000);
  });

  it("ignores non-429 responses, preserves the longest wait, and unlocks at its deadline", async () => {
    const { result } = renderHook(useRetryAfter);
    act(() => result.current.observe(new Response(null, {status:200})));
    expect(result.current.blocked).toBe(false);
    act(() => result.current.observe(new Response(null, {status:429,headers:{"Retry-After":"60"}})));
    act(() => result.current.observe(new Response(null, {status:429,headers:{"Retry-After":"2"}})));
    await act(async () => { await vi.advanceTimersByTimeAsync(59_000); });
    expect(result.current.blocked).toBe(true);
    expect(result.current.isBlocked()).toBe(true);
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(result.current.blocked).toBe(false);
    expect(result.current.isBlocked()).toBe(false);
  });

  it.each([
    ["/auth#reset-password", "Email", "member@example.test", "Send reset link"],
    ["/auth?token=fake-token#set-password", "New password", "SafePassword123!", "Save password"],
  ])("blocks %s submit and programmatic resubmission until Retry-After ends", async (path, field, value, button) => {
    const fetchMock = vi.fn<typeof fetch>(async input => {
      if (String(input) === "/api/auth/check-reset-token") return Response.json({valid:true});
      return Response.json({code:"RATE_LIMITED"}, {status:429,headers:{"Retry-After":"60"}});
    });
    vi.stubGlobal("fetch", fetchMock);
    window.history.replaceState(null, "", path);
    render(<AuthProviders><AuthScreen /></AuthProviders>);
    await act(async () => { await vi.advanceTimersByTimeAsync(20); });
    fireEvent.change(screen.getByLabelText(field), {target:{value}});
    const submit = screen.getByRole("button", {name:button});
    expect(submit).toBeEnabled();
    await act(async () => { fireEvent.click(submit); await vi.advanceTimersByTimeAsync(20); });
    expect(submit).toBeDisabled();
    const calls = fetchMock.mock.calls.length;
    fireEvent.submit(submit.closest("form")!);
    expect(fetchMock).toHaveBeenCalledTimes(calls);
    await act(async () => { await vi.advanceTimersByTimeAsync(59_000); });
    expect(submit).toBeDisabled();
    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
    expect(submit).toBeEnabled();
  });
});
