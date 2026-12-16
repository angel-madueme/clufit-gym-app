// no database
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/server/db/client";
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
  failUserUpdateOnce: false,
}));

function cloneChallenge(row: FakeChallengeRow): FakeChallengeRow {
  return {
    ...row,
    expiresAt: new Date(row.expiresAt.getTime()),
    resendAfter: new Date(row.resendAfter.getTime()),
    usedAt: row.usedAt ? new Date(row.usedAt.getTime()) : null,
    createdAt: new Date(row.createdAt.getTime()),
  };
}

function cloneUser(row: FakeUserRow): FakeUserRow {
  return {
    ...row,
    emailVerifiedAt: row.emailVerifiedAt
      ? new Date(row.emailVerifiedAt.getTime())
      : null,
  };
}

function matchesChallengeWhere(
  row: FakeChallengeRow,
  where: {
    id?: string;
    codeHash?: string;
    resendAfter?: Date;
    userId?: string;
    usedAt?: Date | null;
    wrongAttempts?: number | { lt?: number };
    expiresAt?: { gt?: Date };
  },
): boolean {
  if (where.codeHash !== undefined && row.codeHash !== where.codeHash) return false;
  if (where.resendAfter && row.resendAfter.getTime() !== where.resendAfter.getTime()) return false;
  if (where.id !== undefined && row.id !== where.id) return false;
  if (where.userId !== undefined && row.userId !== where.userId) return false;
  if ("usedAt" in where && row.usedAt !== where.usedAt) return false;
  if (typeof where.wrongAttempts === "number" && row.wrongAttempts !== where.wrongAttempts) {
    return false;
  }
  if (
    typeof where.wrongAttempts === "object" &&
    where.wrongAttempts?.lt !== undefined &&
    !(row.wrongAttempts < where.wrongAttempts.lt)
  ) {
    return false;
  }
  if (
    where.expiresAt?.gt !== undefined &&
    !(row.expiresAt.getTime() > where.expiresAt.gt.getTime())
  ) {
    return false;
  }
  return true;
}

function makeNotFoundError(model: string): Error {
  return Object.assign(
    new Error(`An operation failed because it depends on one or more records (${model}).`),
    { code: "P2025" },
  );
}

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
  state.failUserUpdateOnce = false;
}

vi.mock("@/server/auth/get-current-user", () => ({
  getCurrentUser: vi.fn(async () => state.currentUser),
}));

vi.mock("@/server/db/client", () => {
  let queue: Promise<void> = Promise.resolve();
  const emailVerificationCodeDelegate = {
    findUnique: vi.fn(
      async ({ where }: { where: { userId?: string; id?: string } }) => {
        const found = state.challenges.find((row) =>
          matchesChallengeWhere(row, where),
        );
        return found ? cloneChallenge(found) : null;
      },
    ),
    create: vi.fn(async ({ data }: { data: Omit<FakeChallengeRow, "id"> }) => {
      if (state.challenges.some(r => r.userId === data.userId)) throw Object.assign(new Error("Unique"), { code: "P2002" });
      const row = { id: "code-" + (state.challenges.length + 1), ...data };
      state.challenges.push(row); return cloneChallenge(row);
    }),
    update: vi.fn(async ({where,data}: {where: Parameters<typeof matchesChallengeWhere>[1]; data: Partial<Omit<FakeChallengeRow,"wrongAttempts">> & { wrongAttempts?: number | {increment:number} }}) => {
      const row = state.challenges.find(r=>matchesChallengeWhere(r,where));
      if (!row) throw makeNotFoundError("EmailVerificationCode");
      const {wrongAttempts,...rest}=data; Object.assign(row,rest);
      if (typeof wrongAttempts === "number") row.wrongAttempts=wrongAttempts;
      else if (wrongAttempts) row.wrongAttempts+=wrongAttempts.increment;
      return cloneChallenge(row);
    }),
    updateMany: vi.fn(async ({where,data}: {where: Parameters<typeof matchesChallengeWhere>[1]; data: Partial<Omit<FakeChallengeRow,"wrongAttempts">> & {wrongAttempts?: {increment:number}}}) => {
      let count=0;
      for(const row of state.challenges) if(matchesChallengeWhere(row,where)) {
        const {wrongAttempts,...rest}=data;Object.assign(row,rest);
        if(wrongAttempts) row.wrongAttempts+=wrongAttempts.increment;
        count++;
      }
      return {count};
    }),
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
            ...state.challenges[index]!,
            ...update,
          };
          return cloneChallenge(state.challenges[index]!);
        }
        const created: FakeChallengeRow = {
          id: `code-${state.challenges.length + 1}`,
          ...create,
        };
        state.challenges.push(created);
        return cloneChallenge(created);
      },
    ),
  };

  const userDelegate = {
    update: vi.fn(
      async ({
        where,
        data,
      }: {
        where: { id: string };
        data: { emailVerifiedAt?: Date | null };
      }) => {
        if (state.failUserUpdateOnce) {
          state.failUserUpdateOnce = false;
          throw new Error("Simulated DB write failure during commit");
        }
        const user = state.users.find((u) => u.id === where.id);
        if (!user) {
          throw makeNotFoundError("User");
        }
        if ("emailVerifiedAt" in data) {
          user.emailVerifiedAt = data.emailVerifiedAt ?? null;
        }
        if (state.currentUser && state.currentUser.userId === where.id) {
          state.currentUser = {
            ...state.currentUser,
            emailVerified: user.emailVerifiedAt !== null,
          };
        }
        return cloneUser(user);
      },
    ),
  };

  const txClient = {
    emailVerificationCode: emailVerificationCodeDelegate,
    user: userDelegate,
  };

  return {
    prisma: {
      emailVerificationCode: emailVerificationCodeDelegate,
      user: userDelegate,
      $transaction: vi.fn(
        async <T,>(callback: (client: typeof txClient) => Promise<T>): Promise<T> => {
          const previous = queue;
          let release!: () => void;
          queue = new Promise<void>(resolve => { release = resolve; });
          await previous;
          const usersSnapshot = state.users.map(cloneUser);
          const challengesSnapshot = state.challenges.map(cloneChallenge);
          const currentUserSnapshot = state.currentUser
            ? { ...state.currentUser }
            : null;
          try {
            return await callback(txClient);
          } catch (error) {
            state.users = usersSnapshot;
            state.challenges = challengesSnapshot;
            state.currentUser = currentUserSnapshot;
            throw error;
          } finally { release(); }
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

  it("Verifies code issued by request-code, verifies newest code issued by resend-code, rolls back failed tx, and emits safe logs", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    // 1. Issue code via request-code -> run after() -> extract plain 6-digit code from email.
    const reqRes = await requestCodePost(makePost("/api/auth/request-code"));
    expect(reqRes.status).toBe(200);
    expect(state.afterCallbacks).toHaveLength(1);
    await state.afterCallbacks[0]!();
    const firstCode = (
      state.sendMailMock.mock.calls[0]?.[0] as { text: string }
    ).text.match(/\b(\d{6})\b/)?.[1];
    expect(firstCode).toBeDefined();

    // 2. Wrong attempts 1..4 persist on the row; 5th persists 5 and returns TOO_MANY_ATTEMPTS.
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const wrong = await verifyPost(
        makePost("/api/auth/verify-email", { code: "000000" }),
      );
      expect(wrong.status).toBe(400);
      expect(state.challenges[0]?.wrongAttempts).toBe(attempt);
    }
    const fifth = await verifyPost(
      makePost("/api/auth/verify-email", { code: "000000" }),
    );
    expect(fifth.status).toBe(400);
    expect(await fifth.json()).toEqual({
      code: "TOO_MANY_ATTEMPTS",
      error: authCopy.errors.tooManyWrongCodes,
    });
    expect(state.challenges[0]?.wrongAttempts).toBe(5);

    // 3. Rollback check: if tx fails after setting usedAt, usedAt rolls back to null and emailVerifiedAt stays null.
    state.challenges[0]!.wrongAttempts = 0;
    state.failUserUpdateOnce = true;
    const txFailRes = await verifyPost(
      makePost("/api/auth/verify-email", { code: firstCode! }),
    );
    expect(txFailRes.status).toBe(500);
    expect(state.challenges[0]?.usedAt).toBeNull();
    expect(state.users[0]?.emailVerifiedAt).toBeNull();

    // 4. Correct code from request-code verifies cleanly and populates emailVerifiedAt and usedAt.
    const verifyFirstRes = await verifyPost(
      makePost("/api/auth/verify-email", { code: firstCode! }),
    );
    expect(verifyFirstRes.status).toBe(200);
    expect(state.users[0]?.emailVerifiedAt).toBeInstanceOf(Date);
    expect(state.challenges[0]?.usedAt).toBeInstanceOf(Date);

    // 5. Reset verification to test resend-code -> verify-email with the newest email code.
    state.users[0]!.emailVerifiedAt = null;
    state.currentUser = { ...state.currentUser!, emailVerified: false };
    vi.setSystemTime(new Date("2026-12-15T12:02:00.000Z"));
    const resendRes = await resendPost(makePost("/api/auth/resend-code"));
    expect(resendRes.status).toBe(200);
    await state.afterCallbacks[1]!();
    const newestCode = (
      state.sendMailMock.mock.calls[1]?.[0] as { text: string }
    ).text.match(/\b(\d{6})\b/)?.[1];
    expect(newestCode).toBeDefined();

    const verifyNewestRes = await verifyPost(
      makePost("/api/auth/verify-email", { code: newestCode! }),
    );
    expect(verifyNewestRes.status).toBe(200);
    expect(state.users[0]?.emailVerifiedAt).toEqual(
      new Date("2026-12-15T12:02:00.000Z"),
    );
    expect(state.challenges[0]?.usedAt).toEqual(
      new Date("2026-12-15T12:02:00.000Z"),
    );

    // 6. Safe logging check: outcome & attempt counts logged, zero secrets/ids/emails/codes.
    const formattedLogs = [
      ...infoSpy.mock.calls,
      ...errorSpy.mock.calls,
    ].map((call) => call.map(String).join(" "));
    const allLogs = formattedLogs.join("\n");
    expect(allLogs).toContain("[auth] request-code outcome=SENT attempts=0");
    expect(allLogs).toContain("[auth] verify-email outcome=INVALID_CODE attempts=1");
    expect(allLogs).toContain("[auth] verify-email outcome=TOO_MANY_ATTEMPTS attempts=5");
    expect(allLogs).toContain("[auth] verify-email outcome=OK attempts=0");
    expect(allLogs).not.toContain(firstCode!);
    expect(allLogs).not.toContain(newestCode!);
    expect(allLogs).not.toContain(state.challenges[0]!.codeHash);
    expect(allLogs).not.toContain("member@example.com");
    expect(allLogs).not.toContain("user-1");
    expect(allLogs).not.toContain(TEST_ENV.OTP_PEPPER);
  });
  it.each(["123456", "999999"])("does not consume or increment a replacement challenge after checking %s", async code => {
    await requestCodePost(makePost("/api/auth/request-code"));
    state.challenges[0]!.codeHash = hashVerificationCode("123456");
    const delegate = vi.mocked(prisma.emailVerificationCode.updateMany);
    const original = delegate.getMockImplementation()!;
    delegate.mockImplementationOnce(args => {
      state.challenges[0]!.codeHash = hashVerificationCode("654321");
      return original(args);
    });
    const response = await verifyPost(makePost("/api/auth/verify-email", {code}));
    expect(response.status).toBe(400);
    expect(["INVALID_CODE", "EXPIRED_CODE"]).toContain((await response.json()).code);
    expect(state.challenges[0]!.usedAt).toBeNull();
    expect(state.challenges[0]!.wrongAttempts).toBe(0);
    expect(state.users[0]!.emailVerifiedAt).toBeNull();
  });

  it("allows only one simultaneous initial issuance and one simultaneous resend", async () => {
    const initial = await Promise.all([requestCodePost(makePost("/api/auth/request-code")), requestCodePost(makePost("/api/auth/request-code"))]);
    expect(initial.map(r=>r.status).sort()).toEqual([200,429]);
    expect(state.afterCallbacks).toHaveLength(1);
    vi.setSystemTime(new Date(Date.now()+60_000));
    const resent = await Promise.all([resendPost(makePost("/api/auth/resend-code")), resendPost(makePost("/api/auth/resend-code"))]);
    expect(resent.map(r=>r.status).sort()).toEqual([200,429]);
    expect(state.afterCallbacks).toHaveLength(2);
    expect(state.challenges).toHaveLength(1);
  });

  it("claims only one initial issuance when request and resend overlap", async () => {
    const responses=await Promise.all([requestCodePost(makePost("/api/auth/request-code")),resendPost(makePost("/api/auth/resend-code"))]);
    expect(responses.map(r=>r.status).sort()).toEqual([200,429]);
    expect(state.challenges).toHaveLength(1);
    expect(state.afterCallbacks).toHaveLength(1);
  });

});
