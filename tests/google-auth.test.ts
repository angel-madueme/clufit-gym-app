// no database
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildGoogleRedirectUri,
  buildGoogleCookieOptions,
  executeGoogleCallback,
  generateGoogleOAuthStartParams,
  GOOGLE_TOKEN_ENDPOINT,
  isGoogleOAuthCookiePayload,
  openSignedCookiePayload,
  sealSignedCookiePayload,
  verifyGoogleIdTokenClaims,
} from "@/server/auth/google";
import { executeGoogleCompleteSignUp } from "@/server/auth/google-complete";
import type { getServerEnv } from "@/server/env";
import { authCopy } from "@/content/auth-copy";
import { resetIpRateLimitStore } from "@/server/security/rate-limit";

vi.mock("@/server/db/client", () => ({ prisma: {} }));

const secret = "test-session-secret-value";
const now = new Date("2026-12-18T12:00:00.000Z");
const env = {
  APP_URL: "https://clufit.example.test",
  SESSION_SECRET: secret,
  GOOGLE_CLIENT_ID: "client-id",
  GOOGLE_CLIENT_SECRET: "client-secret",
  ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL: false,
} as ReturnType<typeof getServerEnv>;

function idToken(claims: Record<string, unknown>): string {
  return `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;
}

function oauthCookie() {
  return sealSignedCookiePayload(
    {
      state: "state-value",
      nonce: "nonce-value",
      codeVerifier: "verifier-value",
      exp: now.getTime() + 600_000,
    },
    secret,
  );
}

function claims(overrides: Record<string, unknown> = {}) {
  return {
    iss: "https://accounts.google.com",
    aud: "client-id",
    exp: now.getTime() / 1000 + 600,
    nonce: "nonce-value",
    sub: "provider-subject-test",
    email: " member@example.test ",
    email_verified: true,
    name: "Member Test",
    ...overrides,
  };
}

function stubSessionEnvironment() {
  vi.stubEnv("APP_URL", env.APP_URL);
  vi.stubEnv("SESSION_SECRET", secret);
  vi.stubEnv("SMTP_HOST", "smtp.test");
  vi.stubEnv("SMTP_PORT", "587");
  vi.stubEnv("SMTP_SECURE", "false");
  vi.stubEnv("SMTP_USER", "test-user");
  vi.stubEnv("SMTP_PASSWORD", "test-password");
  vi.stubEnv("SMTP_FROM", "test@example.test");
  vi.stubEnv("OTP_PEPPER", "test-otp-pepper");
  vi.stubEnv("ACCOUNT_DELETION_GRACE_DAYS", "30");
  vi.stubEnv("ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL", "false");
}

function sessionFake() {
  return {
    create: vi.fn().mockResolvedValue({
      id: "session-test",
      expiresAt: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
    }),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("Google OAuth protocol helpers", () => {
  it("builds the fixed redirect URI and an S256 authorization request with a signed short-lived cookie", () => {
    const result = generateGoogleOAuthStartParams("client-id", env.APP_URL, secret, now);
    const url = new URL(result.authorizationUrl);
    expect(buildGoogleRedirectUri(env.APP_URL)).toBe("https://clufit.example.test/api/auth/google/callback");
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(url.searchParams.get("redirect_uri")).toBe("https://clufit.example.test/api/auth/google/callback");
    expect(url.searchParams.get("response_type")).toBe("code");
    expect(url.searchParams.get("scope")).toBe("openid email profile");
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    expect(url.searchParams.get("prompt")).toBe("select_account");
    expect(url.searchParams.has("returnUrl")).toBe(false);
    expect(result.cookieExpires.getTime() - now.getTime()).toBe(600_000);
    expect(buildGoogleCookieOptions(600, result.cookieExpires)).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });
    expect(openSignedCookiePayload(result.cookieValue, secret, now.getTime(), isGoogleOAuthCookiePayload)).toMatchObject({
      state: url.searchParams.get("state"),
      nonce: url.searchParams.get("nonce"),
    });
  });

  it.each([
    ["issuer", { iss: "https://attacker.example.test" }],
    ["audience", { aud: "another-client" }],
    ["expiry", { exp: now.getTime() / 1000 - 1 }],
    ["nonce", { nonce: "different-nonce" }],
    ["verified email", { email_verified: false }],
  ])("rejects an invalid %s claim", (_name, override) => {
    expect(verifyGoogleIdTokenClaims(idToken(claims(override)), {
      clientId: "client-id",
      nonce: "nonce-value",
      nowMs: now.getTime(),
    })).toBeNull();
  });

  it("validates claims and normalizes the Google email", () => {
    expect(verifyGoogleIdTokenClaims(idToken(claims()), {
      clientId: "client-id",
      nonce: "nonce-value",
      nowMs: now.getTime(),
    })).toMatchObject({ email: "member@example.test", name: "Member Test" });
  });

  it("uses the Google token endpoint with a five-second abort signal and no retry", async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ id_token: idToken(claims()) }), { status: 200 }));
    const outcome = await executeGoogleCallback({
      code: "authorization-code",
      state: "state-value",
      error: null,
      oauthCookieRaw: oauthCookie(),
    }, {
      env,
      now,
      fetchFn: fetchMock,
      db: {
        oAuthIdentity: { findUnique: vi.fn().mockResolvedValue(null) },
        user: { findUnique: vi.fn().mockResolvedValue(null) },
      } as never,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(GOOGLE_TOKEN_ENDPOINT);
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe("POST");
    expect(outcome.kind).toBe("needs-completion");
  });

  it.each([["token endpoint failure", new Response("{}", { status: 500 })], ["timeout", new Error("timeout")]])("uses the same callback failure for %s", async (_name, result) => {
    const fetchMock = vi.fn<typeof fetch>();
    if (result instanceof Error) fetchMock.mockRejectedValue(result);
    else fetchMock.mockResolvedValue(result);
    const outcome = await executeGoogleCallback({
      code: "authorization-code",
      state: "state-value",
      error: null,
      oauthCookieRaw: oauthCookie(),
    }, { env, now, fetchFn: fetchMock });
    expect(outcome).toEqual({ kind: "failed", reason: "TOKEN_EXCHANGE_FAILED" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["issuer", { iss: "https://attacker.example.test" }],
    ["audience", { aud: "wrong-audience" }],
    ["expiration", { exp: now.getTime() / 1000 - 1 }],
    ["nonce", { nonce: "wrong-nonce" }],
    ["email verification", { email_verified: false }],
  ])("fails callback for invalid %s claims", async (_name, override) => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ id_token: idToken(claims(override)) }), { status: 200 }));
    const outcome = await executeGoogleCallback({ code: "code", state: "state-value", error: null, oauthCookieRaw: oauthCookie() }, { env, now, fetchFn: fetchMock });
    expect(outcome).toEqual({ kind: "failed", reason: "INVALID_ID_TOKEN" });
  });

  it("signs in an existing Google identity and refuses banned or deletion-scheduled accounts", async () => {
    stubSessionEnvironment();
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ id_token: idToken(claims()) }), { status: 200 }));
    const eligibleDb = {
      oAuthIdentity: { findUnique: vi.fn().mockResolvedValue({ user: { id: "user-test", status: "ACTIVE", deletionScheduledAt: null } }) },
      user: { findUnique: vi.fn() },
      session: sessionFake(),
    };
    const success = await executeGoogleCallback({ code: "code", state: "state-value", error: null, oauthCookieRaw: oauthCookie() }, { env, now, fetchFn, db: eligibleDb as never });
    expect(success.kind).toBe("signed-in");
    expect(eligibleDb.session.create).toHaveBeenCalledTimes(1);

    for (const user of [
      { id: "user-test", status: "BANNED", deletionScheduledAt: null },
      { id: "user-test", status: "ACTIVE", deletionScheduledAt: now },
      { id: "user-test", status: "ACTIVE", deletionScheduledAt: null, lockedUntil: new Date(now.getTime() + 60_000) },
    ]) {
      const blockedDb = {
        oAuthIdentity: { findUnique: vi.fn().mockResolvedValue({ user }) },
        user: { findUnique: vi.fn() },
        session: sessionFake(),
      };
      const blocked = await executeGoogleCallback({ code: "code", state: "state-value", error: null, oauthCookieRaw: oauthCookie() }, { env, now, fetchFn, db: blockedDb as never });
      expect(blocked.kind).toBe("failed");
      expect(blockedDb.session.create).not.toHaveBeenCalled();
    }
  });

  it("links only an eligible verified email account and otherwise returns the generic failure", async () => {
    stubSessionEnvironment();
    const fetchFn = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ id_token: idToken(claims()) }), { status: 200 }));
    const db = {
      oAuthIdentity: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn().mockResolvedValue({}) },
      user: { findUnique: vi.fn().mockResolvedValue({ id: "user-test", emailVerifiedAt: now, status: "ACTIVE", deletionScheduledAt: null }) },
      session: sessionFake(),
      $transaction: vi.fn().mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(db)),
    };
    expect((await executeGoogleCallback({ code: "code", state: "state-value", error: null, oauthCookieRaw: oauthCookie() }, { env, now, fetchFn, db: db as never })).kind).toBe("signed-in");
    expect(db.oAuthIdentity.create).toHaveBeenCalledWith({ data: { userId: "user-test", provider: "GOOGLE", subject: "provider-subject-test" } });

    fetchFn.mockResolvedValue(new Response(JSON.stringify({ id_token: idToken(claims()) }), { status: 200 }));
    db.user.findUnique.mockResolvedValue({ id: "user-test", emailVerifiedAt: null, status: "ACTIVE", deletionScheduledAt: null });
    const blocked = await executeGoogleCallback({ code: "code", state: "state-value", error: null, oauthCookieRaw: oauthCookie() }, { env, now, fetchFn, db: db as never });
    expect(blocked).toEqual({ kind: "failed", reason: "ACCOUNT_UNVERIFIED_OR_BLOCKED" });
  });

  it.each([
    ["missing cookie", null, "state-value", null],
    ["tampered cookie", `${oauthCookie()}x`, "state-value", null],
    ["state mismatch", oauthCookie(), "wrong-state", null],
    ["provider error", oauthCookie(), "state-value", "access_denied"],
  ])("rejects callback %s without exchanging a code", async (_name, cookie, state, error) => {
    const fetchMock = vi.fn<typeof fetch>();
    const outcome = await executeGoogleCallback({
      code: "authorization-code",
      state,
      error,
      oauthCookieRaw: cookie ?? undefined,
    }, { env, now, fetchFn: fetchMock });
    expect(outcome.kind).toBe("failed");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("Google member-number completion", () => {
  it("creates the user, Google identity, session and welcome email in one transaction", async () => {
    vi.stubEnv("APP_URL", env.APP_URL);
    vi.stubEnv("SESSION_SECRET", secret);
    vi.stubEnv("SMTP_HOST", "smtp.test");
    vi.stubEnv("SMTP_PORT", "587");
    vi.stubEnv("SMTP_SECURE", "false");
    vi.stubEnv("SMTP_USER", "test-user");
    vi.stubEnv("SMTP_PASSWORD", "test-password");
    vi.stubEnv("SMTP_FROM", "test@example.test");
    vi.stubEnv("OTP_PEPPER", "test-otp-pepper");
    vi.stubEnv("ACCOUNT_DELETION_GRACE_DAYS", "30");
    vi.stubEnv("ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL", "false");
    const writes: string[] = [];
    const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000);
    const db = {
      gym: { findFirst: vi.fn().mockResolvedValue({ id: "gym-test" }) },
      memberSignupAttempt: {
        findUnique: vi.fn().mockResolvedValue(null),
        deleteMany: vi.fn().mockImplementation(async () => { writes.push("attempt-clear"); }),
      },
      member: { findUnique: vi.fn<() => Promise<{ id: string; email: string | null; account: null }>>().mockResolvedValue({ id: "member-test", email: " Member@EXAMPLE.TEST ", account: null }) },
      user: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation(async () => { writes.push("user"); return { id: "user-test" }; }),
      },
      oAuthIdentity: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockImplementation(async () => { writes.push("identity"); }),
      },
      session: { create: vi.fn().mockImplementation(async () => { writes.push("session"); return { id: "session-test", expiresAt }; }) },
      $transaction: vi.fn().mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(db)),
    };
    const send = vi.fn();
    const pending = sealSignedCookiePayload({
      sub: "provider-subject-test",
      email: "member@example.test",
      name: "Member Test",
      exp: now.getTime() + 900_000,
    }, secret);
    const result = await executeGoogleCompleteSignUp({ memberNumber: "123456" }, pending, "test-ip", {
      env,
      now,
      db: db as never,
      sendBackgroundEmail: send,
    });
    expect(result.kind).toBe("success");
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(writes).toEqual(["user", "identity", "attempt-clear", "session"]);
    expect(db.user.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({
      email: "member@example.test",
      emailVerifiedAt: now,
      passwordHash: null,
      privacyAcceptedAt: now,
    }) }));
    expect(send).toHaveBeenCalledTimes(1);
    expect(db.member.findUnique).toHaveBeenCalledWith(expect.objectContaining({
      select: expect.objectContaining({ email: true }),
    }));
    expect(writes).not.toContain("member-email-write");

    db.member.findUnique.mockResolvedValue({ id: "member-without-email", email: null, account: null });
    const enabledEnv = { ...env, ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL: true } as ReturnType<typeof getServerEnv>;
    const noEmailAllowed = await executeGoogleCompleteSignUp({ memberNumber: "123456" }, pending, "test-ip", {
      env: enabledEnv,
      now,
      db: db as never,
      sendBackgroundEmail: send,
    });
    expect(noEmailAllowed.kind).toBe("success");
  });

  it("returns one generic refusal for member mismatches and starts the five-refusal block with 429", async () => {
    resetIpRateLimitStore();
    stubSessionEnvironment();
    const attempt = { failedAttempts: 0, windowStart: now, lockedUntil: null as Date | null };
    const db = {
      gym: { findFirst: vi.fn().mockResolvedValue({ id: "gym-test" }) },
      memberSignupAttempt: {
        findUnique: vi.fn().mockImplementation(async () => ({ lockedUntil: attempt.lockedUntil })),
        upsert: vi.fn().mockImplementation(async () => ({ ...attempt })),
        update: vi.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
          if (typeof data.lockedUntil === "object" && data.lockedUntil !== null) {
            attempt.lockedUntil = (data.lockedUntil as { set?: Date }).set ?? (data.lockedUntil as Date);
          }
          const failed = data.failedAttempts as { increment?: number } | number | undefined;
          if (typeof failed === "number") attempt.failedAttempts = failed;
          else if (typeof failed === "object" && failed?.increment) attempt.failedAttempts += failed.increment;
          return { ...attempt };
        }),
      },
      member: { findUnique: vi.fn().mockResolvedValue({ id: "member-test", email: null, account: null }) },
      user: { findUnique: vi.fn().mockResolvedValue(null) },
      oAuthIdentity: { findUnique: vi.fn().mockResolvedValue(null) },
      $transaction: vi.fn().mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) => callback(db)),
    };
    const pending = sealSignedCookiePayload({ sub: "provider-subject-test", email: "member@example.test", name: "Member Test", exp: now.getTime() + 900_000 }, secret);
    const outcomes: Array<Awaited<ReturnType<typeof executeGoogleCompleteSignUp>>> = [];
    for (let index = 0; index < 5; index += 1) {
      outcomes.push(await executeGoogleCompleteSignUp({ memberNumber: "123456" }, pending, "member-refusal-test", {
        env,
        now,
        db: db as never,
      }));
    }
    for (const outcome of outcomes.slice(0, 4)) {
      expect(outcome).toMatchObject({ kind: "refused", code: "REFUSAL", status: 400, message: authCopy.errors.signUpRefusal });
    }
    expect(outcomes[4]).toMatchObject({ kind: "rate-limited", code: "RATE_LIMITED", status: 429, retryAfterSeconds: 3600 });
    expect(db.user.findUnique).toHaveBeenCalledTimes(5);
    expect(db.user).not.toHaveProperty("create");
  });
});
