// no database
import { afterEach, describe, expect, it } from "vitest";
import { getClientIp, UNKNOWN_CLIENT_IP } from "@/server/security/client-ip";
import {
  checkIpRateLimit,
  IP_RATE_LIMIT_MAX_ATTEMPTS,
  IP_RATE_LIMIT_WINDOW_MS,
  recordIpFailedAttempt,
  resetIpRateLimitStore,
} from "@/server/security/rate-limit";

const BASE_ENV = {
  APP_URL: "http://localhost:3000",
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_SECURE: "false",
  SMTP_USER: "smtp-test-user",
  SMTP_PASSWORD: "test-smtp-password",
  SMTP_FROM: "Clufit <no-reply@example.test>",
  OTP_PEPPER: "test-otp-pepper",
  SESSION_SECRET: "test-session-secret",
  ACCOUNT_DELETION_GRACE_DAYS: "30",
};

describe("Client IP extraction and in-memory IP rate limiter", () => {
  afterEach(() => {
    resetIpRateLimitStore();
    for (const key of Object.keys(BASE_ENV)) {
      delete process.env[key];
    }
    delete process.env.TRUSTED_IP_HEADER;
  });

  it("Uses a single shared 'unknown' bucket when TRUSTED_IP_HEADER is unset even with forwarded headers", () => {
    Object.assign(process.env, BASE_ENV);
    delete process.env.TRUSTED_IP_HEADER;

    const headers = new Headers({
      "x-forwarded-for": "203.0.113.10",
      "x-real-ip": "203.0.113.11",
    });

    expect(getClientIp(headers)).toBe(UNKNOWN_CLIENT_IP);
    expect(getClientIp(headers, { trustedHeaderName: undefined })).toBe(
      UNKNOWN_CLIENT_IP,
    );
  });

  it("Reads the client IP only from the configured TRUSTED_IP_HEADER when set", () => {
    Object.assign(process.env, {
      ...BASE_ENV,
      TRUSTED_IP_HEADER: "x-proxy-client-ip",
    });

    const headers = new Headers({
      "x-forwarded-for": "203.0.113.99",
      "x-proxy-client-ip": "198.51.100.25, 10.0.0.1",
    });

    expect(getClientIp(headers)).toBe("198.51.100.25");
    expect(getClientIp(new Headers())).toBe(UNKNOWN_CLIENT_IP);
  });

  it("Allows 20 failed attempts in 15 minutes, blocks on 21st, and resets after window expiry", () => {
    const startMs = 1_700_000_000_000;
    const key = "198.51.100.7";

    for (let attempt = 1; attempt <= IP_RATE_LIMIT_MAX_ATTEMPTS; attempt += 1) {
      expect(checkIpRateLimit(key, { nowMs: startMs }).allowed).toBe(true);
      recordIpFailedAttempt(key, { nowMs: startMs });
    }

    const blocked = checkIpRateLimit(key, { nowMs: startMs + 5_000 });
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(
      Math.ceil((IP_RATE_LIMIT_WINDOW_MS - 5_000) / 1000),
    );

    const afterWindow = checkIpRateLimit(key, {
      nowMs: startMs + IP_RATE_LIMIT_WINDOW_MS,
    });
    expect(afterWindow.allowed).toBe(true);
  });
});
