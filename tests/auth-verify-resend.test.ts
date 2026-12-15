// no database
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authCopy } from "@/content/auth-copy";
import { hashVerificationCode } from "@/server/auth/codes";
import type { CurrentUser } from "@/server/auth/get-current-user";
import { MAX_VERIFICATION_WRONG_ATTEMPTS } from "@/server/auth/verify-email";
import {
  resetAccountCodeIssuanceStore,
  resetIpRateLimitStore,
} from "@/server/security/rate-limit";

interface FakeUserRow {
  id: string;
  memberId: string;
  email: string;
  emailVerifiedAt: Date | null;
}

interface FakeChallengeRow {
  id: string;
  userId: string;
  codeHash: string;
  wrongAttempts: number;
  expiresAt: Date;
  resendAfter: Date;
  usedAt: Date | null;
  createdAt: Date;
}

const state = vi.hoisted(() => ({
  currentUser: null as CurrentUser | null,
  users: [] as FakeUserRow[],
  challenges: [] as FakeChallengeRow[],
  afterCallbacks: [] as Array<() => Promise<void> | void>,
  sendMailMock: vi.fn(),
  createTransportMock: vi.fn(),
}));

function resetState() {
  state.currentUser = {
    userId: "user-1",
    memberId: "member-1",
    email: "member@example.com",
    emailVerified: false,
  };
  state.users = [
    {
      id: "user-1",
      memberId: "member-1",
      email: "member@example.com",
      emailVerifiedAt: null,
    },
  ];
  state.challenges = [];
  state.afterCallbacks = [];
}

vi.mock("@/server/auth/get-current-user", () => ({
  getCurrentUser: vi.fn(async () => state.currentUser),
}));

vi.mock("@/server/db/client", () => {
  const tx = {
    emailVerificationCode: {
      findUnique: vi.fn(async ({ where }: { where: { id: string } }) => {
        return state.challenges.find((c) => c.id === where.id) ?? null;
      }),
      updateMany: vi.fn(
        async ({
          where,
          data,
        }: {
          where: {
            id: string;
            usedAt: null;
            wrongAttempts: { lt: number };
            expiresAt: { gt: Date };
          };
          data: { usedAt: Date };
        }) => {
          const found = state.challenges.find(
            (c) =>
              c.id === where.id &&
              c.usedAt === null &&
              c.wrongAttempts < where.wrongAttempts.lt &&
              c.expiresAt > where.expiresAt.gt,
          );
          if (!found) return { count: 0 };
          found.usedAt = data.usedAt;
          return { count: 1 };
        },
      ),
    },
    user: {
      update: vi.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { emailVerifiedAt: Date };
        }) => {
          const user = state.users.find((u) => u.id === where.id);
          if (user) {
            user.emailVerifiedAt = data.emailVerifiedAt;
          }
          if (state.currentUser && state.currentUser.userId === where.id) {
            state.currentUser = { ...state.currentUser, emailVerified: true };
          }
          return user;
        },
      ),
    },
  };

  return {
    prisma: {
      emailVerificationCode: {
        findUnique: vi.fn(
          async ({ where }: { where: { userId?: string; id?: string } }) => {
            if (where.userId) {
              return (
                state.challenges.find((c) => c.userId === where.userId) ?? null
              );
            }
            return state.challenges.find((c) => c.id === where.id) ?? null;
          },
        ),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string };
            data: { wrongAttempts: { increment: number } };
          }) => {
            const found = state.challenges.find((c) => c.id === where.id);
            if (!found) {
              throw new Error("Missing challenge");
            }
            found.wrongAttempts += data.wrongAttempts.increment;
            return { wrongAttempts: found.wrongAttempts };
          },
        ),
        upsert: vi.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: { userId: string };
            create: Omit<FakeChallengeRow, "id">;
            update: Omit<FakeChallengeRow, "id" | "userId">;
          }) => {
            const index = state.challenges.findIndex(
              (c) => c.userId === where.userId,
            );
            if (index >= 0) {
              state.challenges[index] = {
                ...state.challenges[index],
                ...update,
              };
              return state.challenges[index];
            }
            const created: FakeChallengeRow = {
              id: `code-${state.challenges.length + 1}`,
              ...create,
            };
            state.challenges.push(created);
            return created;
          },
        ),
      },
      $transaction: vi.fn(
        async (callback: (client: typeof tx) => Promise<void>) => {
          await callback(tx);
        },
      ),
    },
  };
});

vi.mock("nodemailer", () => ({
  default: {
    createTransport: (...args: unknown[]) => state.createTransportMock(...args),
  },
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return {
    ...actual,
    after: (callback: () => Promise<void> | void) => {
      state.afterCallbacks.push(callback);
    },
  };
});

import { POST as verifyPost } from "@/app/api/auth/verify-email/route";
import { POST as resendPost } from "@/app/api/auth/resend-code/route";
import { POST as requestCodePost } from "@/app/api/auth/request-code/route";

const TEST_ENV = {
  APP_URL: "http://localhost:3000",
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_SECURE: "false",
  SMTP_USER: "smtp-test-user",
  SMTP_PASSWORD: "smtp-test-password-never-logged",
  SMTP_FROM: "Clufit <no-reply@example.test>",
  OTP_PEPPER: "test-otp-pepper-never-logged",
  SESSION_SECRET: "test-session-secret-never-logged",
  ACCOUNT_DELETION_GRACE_DAYS: "30",
};

function makePost(path: string, body: Record<string, unknown> = {}): Request {
  return new Request(`http://localhost:3000${path}`, {
    method: "POST",
    headers: {
      Origin: "http://localhost:3000",
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/auth/verify-email and POST /api/auth/resend-code", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T12:00:00.000Z"));
    Object.assign(process.env, TEST_ENV);
    resetState();
    resetIpRateLimitStore();
    resetAccountCodeIssuanceStore();
    state.sendMailMock.mockReset();
    state.sendMailMock.mockResolvedValue({ messageId: "<verify-1@example.test>" });
    state.createTransportMock.mockReset();
    state.createTransportMock.mockReturnValue({ sendMail: state.sendMailMock });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    for (const key of Object.keys(TEST_ENV)) {
      delete process.env[key];
    }
  });

  it("Returns 401 when unauthenticated on verify-email and resend-code", async () => {
    state.currentUser = null;

    const verifyRes = await verifyPost(
      makePost("/api/auth/verify-email", { code: "123456" }),
    );
    expect(verifyRes.status).toBe(401);

    const resendRes = await resendPost(makePost("/api/auth/resend-code"));
    expect(resendRes.status).toBe(401);

    const requestRes = await requestCodePost(makePost("/api/auth/request-code"));
    expect(requestRes.status).toBe(401);
  });

  it("Returns EXPIRED_CODE when verifying with no active code row on the account", async () => {
    const res = await verifyPost(
      makePost("/api/auth/verify-email", { code: "123456" }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      code: "EXPIRED_CODE",
      error: authCopy.errors.expiredCode,
    });
  });

  it("Idempotently requests verification codes: sends once when missing/expired/used and reuses active challenge without emailing", async () => {
    const start = new Date("2026-12-15T12:00:00.000Z");

    // 1. No code row yet -> creates row, emails code, returns 60s resendAfter.
    const first = await requestCodePost(makePost("/api/auth/request-code"));
    expect(first.status).toBe(200);
    const firstJson = (await first.json()) as {
      ok: boolean;
      resendAfter: string;
    };
    expect(firstJson.ok).toBe(true);
    expect(firstJson.resendAfter).toBe(
      new Date(start.getTime() + 60 * 1000).toISOString(),
    );
    expect(state.challenges).toHaveLength(1);
    expect(state.afterCallbacks).toHaveLength(1);
    const initialHash = state.challenges[0]!.codeHash;

    // 2. Reopening pop-up 5 minutes later (< 10 min) sends nothing and returns stored resendAfter.
    vi.setSystemTime(new Date(start.getTime() + 5 * 60 * 1000));
    const reopen = await requestCodePost(makePost("/api/auth/request-code"));
    expect(reopen.status).toBe(200);
    expect(await reopen.json()).toEqual({
      ok: true,
      resendAfter: firstJson.resendAfter,
    });
    expect(state.challenges[0]!.codeHash).toBe(initialHash);
    expect(state.afterCallbacks).toHaveLength(1);

    // 3. After 10-minute expiry -> replaces single row with new hash and sends email.
    const afterExpiry = new Date(start.getTime() + 11 * 60 * 1000);
    vi.setSystemTime(afterExpiry);
    const expiredReopen = await requestCodePost(
      makePost("/api/auth/request-code"),
    );
    expect(expiredReopen.status).toBe(200);
    expect(state.challenges).toHaveLength(1);
    expect(state.challenges[0]!.codeHash).not.toBe(initialHash);
    expect(state.challenges[0]!.wrongAttempts).toBe(0);
    expect(state.challenges[0]!.resendAfter).toEqual(
      new Date(afterExpiry.getTime() + 60 * 1000),
    );
    expect(state.afterCallbacks).toHaveLength(2);

    // 4. Rejects bad Origin with 403 and verified user returns alreadyVerified.
    const badOrigin = await requestCodePost(
      new Request("http://localhost:3000/api/auth/request-code", {
        method: "POST",
        headers: {
          Origin: "https://evil.example",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      }),
    );
    expect(badOrigin.status).toBe(403);

    state.currentUser = { ...state.currentUser!, emailVerified: true };
    const verifiedRes = await requestCodePost(
      makePost("/api/auth/request-code"),
    );
    expect(verifiedRes.status).toBe(200);
    expect(await verifiedRes.json()).toEqual({
      ok: true,
      alreadyVerified: true,
    });
  });

  it("Verifies a matching 6-digit code in one transaction and returns success when already verified", async () => {
    const now = new Date("2026-12-15T12:00:00.000Z");
    state.challenges.push({
      id: "code-1",
      userId: "user-1",
      codeHash: hashVerificationCode("048291"),
      wrongAttempts: 0,
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
      resendAfter: new Date(now.getTime() + 60 * 1000),
      usedAt: null,
      createdAt: now,
    });

    const okRes = await verifyPost(
      makePost("/api/auth/verify-email", { code: "048291" }),
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({ ok: true });
    expect(state.users[0]?.emailVerifiedAt).toEqual(now);
    expect(state.challenges[0]?.usedAt).toEqual(now);

    const alreadyRes = await verifyPost(
      makePost("/api/auth/verify-email", { code: "000000" }),
    );
    expect(alreadyRes.status).toBe(200);
    expect(await alreadyRes.json()).toEqual({ ok: true });
  });

  it("Increments wrong attempts, locks the code at the 5th wrong attempt, and rejects expired codes", async () => {
    const now = new Date("2026-12-15T12:00:00.000Z");
    state.challenges.push({
      id: "code-1",
      userId: "user-1",
      codeHash: hashVerificationCode("123456"),
      wrongAttempts: 0,
      expiresAt: new Date(now.getTime() + 10 * 60 * 1000),
      resendAfter: new Date(now.getTime() + 60 * 1000),
      usedAt: null,
      createdAt: now,
    });

    for (let attempt = 1; attempt < MAX_VERIFICATION_WRONG_ATTEMPTS; attempt += 1) {
      const wrong = await verifyPost(
        makePost("/api/auth/verify-email", { code: "999999" }),
      );
      expect(wrong.status).toBe(400);
      expect(await wrong.json()).toEqual({
        code: "INVALID_CODE",
        error: authCopy.errors.invalidCode,
      });
      expect(state.challenges[0]?.wrongAttempts).toBe(attempt);
    }

    const fifth = await verifyPost(
      makePost("/api/auth/verify-email", { code: "999999" }),
    );
    expect(fifth.status).toBe(400);
    expect(await fifth.json()).toEqual({
      code: "TOO_MANY_ATTEMPTS",
      error: authCopy.errors.tooManyWrongCodes,
    });

    // Even the real code is now refused.
    const realAfterExhaust = await verifyPost(
      makePost("/api/auth/verify-email", { code: "123456" }),
    );
    expect(realAfterExhaust.status).toBe(400);
    expect(await realAfterExhaust.json()).toEqual({
      code: "TOO_MANY_ATTEMPTS",
      error: authCopy.errors.tooManyWrongCodes,
    });

    // Reset to fresh expired code -> EXPIRED_CODE.
    state.challenges[0] = {
      ...state.challenges[0],
      wrongAttempts: 0,
      expiresAt: new Date(now.getTime() - 1000),
    };
    const expiredRes = await verifyPost(
      makePost("/api/auth/verify-email", { code: "123456" }),
    );
    expect(expiredRes.status).toBe(400);
    expect(await expiredRes.json()).toEqual({
      code: "EXPIRED_CODE",
      error: authCopy.errors.expiredCode,
    });
  });

  it("Enforces 60s resend cooldown with Retry-After, replaces the single row as a hash, enforces 5 codes/hr, and sends only verification email", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const start = new Date("2026-12-15T12:00:00.000Z");
    const oldHash = hashVerificationCode("111111");
    state.challenges.push({
      id: "code-1",
      userId: "user-1",
      codeHash: oldHash,
      wrongAttempts: 4,
      expiresAt: new Date(start.getTime() + 10 * 60 * 1000),
      resendAfter: new Date(start.getTime() + 45 * 1000),
      usedAt: null,
      createdAt: start,
    });

    const cooldownRes = await resendPost(makePost("/api/auth/resend-code"));
    expect(cooldownRes.status).toBe(429);
    expect(cooldownRes.headers.get("retry-after")).toBe("45");
    expect(await cooldownRes.json()).toEqual({
      code: "RATE_LIMITED",
      error: authCopy.errors.rateLimited,
    });

    // Issue 5 codes across 5 cooldown windows -> 6th in the same hour returns 429 + Retry-After.
    for (let index = 0; index < 5; index += 1) {
      vi.setSystemTime(new Date(start.getTime() + (index + 1) * 65 * 1000));
      const okRes = await resendPost(makePost("/api/auth/resend-code"));
      expect(okRes.status).toBe(200);
      const body = (await okRes.json()) as { ok: boolean; resendAfter: string };
      expect(body.ok).toBe(true);
      expect(state.challenges).toHaveLength(1);
      expect(state.challenges[0]?.wrongAttempts).toBe(0);
      expect(state.challenges[0]?.usedAt).toBeNull();
      expect(state.challenges[0]?.codeHash).not.toBe(oldHash);
    }

    // Old code no longer validates.
    const oldCodeTry = await verifyPost(
      makePost("/api/auth/verify-email", { code: "111111" }),
    );
    expect(oldCodeTry.status).toBe(400);

    // 6th resend within the hour hits hourly cap.
    vi.setSystemTime(new Date(start.getTime() + 6 * 65 * 1000));
    const cappedRes = await resendPost(makePost("/api/auth/resend-code"));
    expect(cappedRes.status).toBe(429);
    expect(Number(cappedRes.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await cappedRes.json()).toEqual({
      code: "RATE_LIMITED",
      error: authCopy.errors.rateLimited,
    });

    // Run queued after() emails -> only verification emails sent, no welcome email, no secrets in logs.
    expect(state.afterCallbacks).toHaveLength(5);
    for (const cb of state.afterCallbacks) {
      await cb();
    }
    expect(state.sendMailMock).toHaveBeenCalledTimes(5);
    for (const call of state.sendMailMock.mock.calls) {
      const payload = call[0] as { subject: string; text: string };
      expect(payload.subject).toBe(authCopy.verificationEmail.subject);
      const codeMatch = payload.text.match(/\b(\d{6})\b/);
      expect(codeMatch?.[1]).toBeDefined();
      expect(infoSpy.mock.calls.flat().join(" ")).not.toContain(codeMatch![1]);
    }
    expect(infoSpy.mock.calls.flat().join(" ")).not.toContain(
      "member@example.com",
    );
    expect(infoSpy.mock.calls.flat().join(" ")).not.toContain(
      TEST_ENV.OTP_PEPPER,
    );
  });
});
