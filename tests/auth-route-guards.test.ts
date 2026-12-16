// no database
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authCopy } from "@/content/auth-copy";
import { getCurrentUser } from "@/server/auth/get-current-user";
import { recordIpFailedAttempt, resetIpRateLimitStore } from "@/server/security/rate-limit";

vi.mock("@/server/db/client", () => ({ prisma: {} }));
vi.mock("@/server/auth/get-current-user", () => ({ getCurrentUser: vi.fn() }));

const routes = [
  ["sign-in", () => import("@/app/api/auth/sign-in/route")],
  ["sign-up", () => import("@/app/api/auth/sign-up/route")],
  ["forgot-password", () => import("@/app/api/auth/forgot-password/route")],
  ["check-reset-token", () => import("@/app/api/auth/check-reset-token/route")],
  ["reset-password", () => import("@/app/api/auth/reset-password/route")],
  ["verify-email", () => import("@/app/api/auth/verify-email/route")],
  ["delete-account", () => import("@/app/api/auth/delete-account/route")],
] as const;

function requestFor(route: string) {
  return new Request(`http://localhost:3000/api/auth/${route}`, {
    method: "POST",
    headers: { Origin: "http://localhost:3000", "Content-Type": "application/json" },
    body: "{}",
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-15T12:00:00Z"));
  const environment = {
    APP_URL: "http://localhost:3000", SMTP_HOST: "smtp.example.test", SMTP_PORT: "587",
    SMTP_SECURE: "false", SMTP_USER: "test-user", SMTP_PASSWORD: "fake-test-value",
    SMTP_FROM: "Clufit <test@example.test>", OTP_PEPPER: "fake-otp-pepper",
    SESSION_SECRET: "fake-session-secret", ACCOUNT_DELETION_GRACE_DAYS: "30",
  };
  for (const [name, value] of Object.entries(environment)) vi.stubEnv(name, value);
  vi.stubEnv("TRUSTED_IP_HEADER", "");
  resetIpRateLimitStore();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("Pre-body POST limits and generic error boundaries", () => {
  it.each(routes)("rejects a blocked IP before %s reads JSON", async (name, load) => {
    for (let failure = 0; failure < 20; failure++) recordIpFailedAttempt("unknown");
    const request = requestFor(name);
    const parse = vi.spyOn(request, "json").mockRejectedValue(new Error("Body must not be read"));
    const response = await (await load()).POST(request);
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("900");
    expect(await response.json()).toEqual({ code: "RATE_LIMITED", error: authCopy.errors.rateLimited });
    expect(parse).not.toHaveBeenCalled();
  });

  it("contains delete-account session lookup failures without exposing the error", async () => {
    vi.mocked(getCurrentUser).mockRejectedValueOnce(new Error("Private lookup detail"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { POST } = await import("@/app/api/auth/delete-account/route");
    const response = await POST(requestFor("delete-account"));
    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({ code: "INTERNAL_ERROR", error: authCopy.errors.generic });
    expect(console.error).toHaveBeenCalledWith("[auth] delete-account outcome=INTERNAL_ERROR");
  });
});
