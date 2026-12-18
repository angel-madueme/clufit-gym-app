// no database
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetIpRateLimitStore } from "@/server/security/rate-limit";

const { getEnvMock, claimSwitchMock } = vi.hoisted(() => ({ getEnvMock: vi.fn(), claimSwitchMock: vi.fn(() => false) }));
vi.mock("@/server/env", () => ({ getServerEnv: getEnvMock, getMemberClaimSwitch: claimSwitchMock }));

import { GET } from "@/app/api/auth/google/start/route";
import { GET as callback } from "@/app/api/auth/google/callback/route";
import { POST as complete } from "@/app/api/auth/google/complete/route";

const baseEnv = {
  APP_URL: "https://clufit.example.test",
  SESSION_SECRET: "test-session-secret",
  GOOGLE_CLIENT_ID: "test-client-id",
  GOOGLE_CLIENT_SECRET: "test-client-secret",
  TRUSTED_IP_HEADER: undefined,
};

beforeEach(() => {
  resetIpRateLimitStore();
  getEnvMock.mockReturnValue(baseEnv);
});

afterEach(() => {
  resetIpRateLimitStore();
  vi.restoreAllMocks();
});

describe("Google OAuth start route", () => {
  it("redirects a partial client pair through the ordinary sign-in failure path", async () => {
    getEnvMock.mockReturnValue({ ...baseEnv, GOOGLE_CLIENT_SECRET: undefined });
    const response = await GET(new Request("https://clufit.example.test/api/auth/google/start"));
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://clufit.example.test/auth?google=error#sign-in");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
  });

  it("sets the secure state cookie and ignores browser return URLs", async () => {
    const response = await GET(new Request("https://clufit.example.test/api/auth/google/start?returnUrl=https%3A%2F%2Fevil.example"));
    expect(response.status).toBe(302);
    const location = new URL(response.headers.get("location")!);
    expect(location.origin).toBe("https://accounts.google.com");
    expect(location.searchParams.get("redirect_uri")).toBe("https://clufit.example.test/api/auth/google/callback");
    expect(location.searchParams.has("returnUrl")).toBe(false);
    const cookie = response.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie.toLowerCase()).toContain("samesite=lax");
  });

  it("enforces the shared per-IP limiter on repeated start requests", async () => {
    for (let attempt = 0; attempt < 20; attempt += 1) {
      expect((await GET(new Request("https://clufit.example.test/api/auth/google/start"))).status).toBe(302);
    }
    const limited = await GET(new Request("https://clufit.example.test/api/auth/google/start"));
    expect(limited.status).toBe(429);
    expect(limited.headers.get("Retry-After")).toBeTruthy();
  });

  it("uses the same no-store, no-referrer callback failure location and clears state", async () => {
    const response = await callback(new Request("https://clufit.example.test/api/auth/google/callback?error=access_denied"));
    expect(response.status).toBe(302);
    expect(response.headers.get("location")).toBe("https://clufit.example.test/auth?google=error#sign-in");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("set-cookie")).toContain("clufit_google_oauth=");
  });

  it("rejects cross-origin completion and treats a missing pending cookie as an expired session", async () => {
    const crossOrigin = await complete(new Request("https://clufit.example.test/api/auth/google/complete", {
      method: "POST",
      headers: { Origin: "https://attacker.example.test", "Content-Type": "application/json" },
      body: JSON.stringify({ memberNumber: "123456" }),
    }));
    expect(crossOrigin.status).toBe(403);

    const expired = await complete(new Request("https://clufit.example.test/api/auth/google/complete", {
      method: "POST",
      headers: { Origin: "https://clufit.example.test", "Content-Type": "application/json" },
      body: JSON.stringify({ memberNumber: "123456" }),
    }));
    expect(expired.status).toBe(400);
    expect(await expired.json()).toMatchObject({ code: "SESSION_EXPIRED" });
  });
});
