// no database
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/server/db/client";
import { authCopy } from "@/content/auth-copy";
import * as passwordHelpers from "@/server/auth/passwords";
import {
  MEMBER_SESSION_COOKIE_NAME,
  MEMBER_SESSION_MAX_AGE_SECONDS,
} from "@/server/auth/session";
import {
  MEMBER_SIGNIN_LOCK_MS,
  MEMBER_SIGNIN_MAX_ATTEMPTS,
} from "@/server/auth/sign-in";
import { resetSignInThrottle } from "@/server/security/sign-in-throttle";
import { hashSessionToken } from "@/server/auth/tokens";
import {
  IP_RATE_LIMIT_MAX_ATTEMPTS,
  resetIpRateLimitStore,
} from "@/server/security/rate-limit";

interface FakeUserRow {
  id: string;
  memberId: string;
  email: string;
  passwordHash: string | null;
  emailVerifiedAt: Date | null;
  status: "ACTIVE" | "BANNED";
  failedLogins: number;
  lockedUntil: Date | null;
  deletionScheduledAt: Date | null;
}

interface FakeSessionRow {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

const state = vi.hoisted(() => ({
  users: [] as FakeUserRow[],
  sessions: [] as FakeSessionRow[],
  cookies: new Map<string, string>(),
  afterCallbacks: [] as Array<() => Promise<void> | void>,
  sendMailMock: vi.fn(),
  createTransportMock: vi.fn(),
}));

function cloneUser(row: FakeUserRow): FakeUserRow {
  return {
    ...row,
    emailVerifiedAt: row.emailVerifiedAt
      ? new Date(row.emailVerifiedAt.getTime())
      : null,
    lockedUntil: row.lockedUntil ? new Date(row.lockedUntil.getTime()) : null,
    deletionScheduledAt: row.deletionScheduledAt
      ? new Date(row.deletionScheduledAt.getTime())
      : null,
  };
}

function cloneSession(row: FakeSessionRow): FakeSessionRow {
  return {
    ...row,
    expiresAt: new Date(row.expiresAt.getTime()),
    revokedAt: row.revokedAt ? new Date(row.revokedAt.getTime()) : null,
  };
}

function matchesUserWhere(
  row: FakeUserRow,
  where: {
    id?: string;
    email?: string;
    passwordHash?: string | null;
    status?: string;
    deletionScheduledAt?: Date | null;
    lockedUntil?: {lte: Date};
    OR?: Array<{ lockedUntil?: null | { lte?: Date } }>;
  },
): boolean {
  if (where.id !== undefined && row.id !== where.id) return false;
  if (where.email !== undefined && row.email !== where.email) return false;
  if (where.passwordHash !== undefined && row.passwordHash !== where.passwordHash) return false;
  if (where.status !== undefined && row.status !== where.status) return false;
  if ("deletionScheduledAt" in where && row.deletionScheduledAt !== where.deletionScheduledAt) return false;
  if (where.lockedUntil && (!row.lockedUntil || row.lockedUntil > where.lockedUntil.lte)) return false;
  if (where.OR) {
    const anyMatch = where.OR.some((clause) => {
      if ("lockedUntil" in clause) {
        if (clause.lockedUntil === null) {
          return row.lockedUntil === null;
        }
        if (clause.lockedUntil?.lte !== undefined) {
          return (
            row.lockedUntil !== null &&
            row.lockedUntil.getTime() <= clause.lockedUntil.lte.getTime()
          );
        }
      }
      return false;
    });
    if (!anyMatch) return false;
  }
  return true;
}

function makeNotFoundError(model: string): Error {
  return Object.assign(
    new Error(`Record not found (${model}).`),
    { code: "P2025" },
  );
}

vi.mock("next/headers", () => ({
  cookies: vi.fn(async () => ({
    get: (name: string) => {
      const value = state.cookies.get(name);
      return value !== undefined ? { value } : undefined;
    },
  })),
}));

vi.mock("@/server/db/client", () => {
  let queue: Promise<void> = Promise.resolve();
  const userDelegate = {
    findUnique: vi.fn(
      async ({ where }: { where: { email?: string; id?: string } }) => {
        const found = state.users.find((u) => matchesUserWhere(u, where));
        return found ? cloneUser(found) : null;
      },
    ),
    update: vi.fn(
      async ({
        where,
        data,
      }: {
        where: { id: string };
        data: {
          failedLogins?: number | { increment?: number };
          lockedUntil?: Date | null;
        };
      }) => {
        const user = state.users.find((u) => u.id === where.id);
        if (!user) throw makeNotFoundError("User");
        if (typeof data.failedLogins === "number") {
          user.failedLogins = data.failedLogins;
        } else if (data.failedLogins?.increment !== undefined) {
          user.failedLogins += data.failedLogins.increment;
        }
        if ("lockedUntil" in data) {
          user.lockedUntil = data.lockedUntil ?? null;
        }
        return cloneUser(user);
      },
    ),
    updateMany: vi.fn(
      async ({
        where,
        data,
      }: {
        where: {
          id?: string;
          OR?: Array<{ lockedUntil?: null | { lte?: Date } }>;
        };
        data: { lockedUntil?: Date | null; failedLogins?: number };
      }) => {
        let count = 0;
        for (const user of state.users) {
          if (matchesUserWhere(user, where)) {
            if ("lockedUntil" in data) {
              user.lockedUntil = data.lockedUntil ?? null;
            }
            if (typeof data.failedLogins === "number") {
              user.failedLogins = data.failedLogins;
            }
            count += 1;
          }
        }
        return { count };
      },
    ),
  };

  const sessionDelegate = {
    create: vi.fn(
      async ({
        data,
      }: {
        data: { userId: string; tokenHash: string; expiresAt: Date };
      }) => {
        const created: FakeSessionRow = {
          id: `session-${state.sessions.length + 1}`,
          userId: data.userId,
          tokenHash: data.tokenHash,
          expiresAt: new Date(data.expiresAt.getTime()),
          revokedAt: null,
        };
        state.sessions.push(created);
        return { id: created.id, expiresAt: created.expiresAt };
      },
    ),
    updateMany: vi.fn(
      async ({
        where,
        data,
      }: {
        where: { tokenHash?: string; revokedAt?: Date | null };
        data: { revokedAt?: Date | null };
      }) => {
        let count = 0;
        for (const session of state.sessions) {
          if (
            (where.tokenHash === undefined ||
              session.tokenHash === where.tokenHash) &&
            (!("revokedAt" in where) || session.revokedAt === where.revokedAt)
          ) {
            if ("revokedAt" in data) {
              session.revokedAt = data.revokedAt ?? null;
            }
            count += 1;
          }
        }
        return { count };
      },
    ),
  };

  const txClient = {
    user: userDelegate,
    session: sessionDelegate,
  };

  return {
    prisma: {
      user: userDelegate,
      session: sessionDelegate,
      $transaction: vi.fn(
        async <T,>(callback: (client: typeof txClient) => Promise<T>): Promise<T> => {
          const previous = queue;
          let release!: () => void;
          queue = new Promise<void>(resolve => { release = resolve; });
          await previous;
          const usersSnapshot = state.users.map(cloneUser);
          const sessionsSnapshot = state.sessions.map(cloneSession);
          try {
            return await callback(txClient);
          } catch (error) {
            state.users = usersSnapshot;
            state.sessions = sessionsSnapshot;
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

import { POST as signInPost } from "@/app/api/auth/sign-in/route";
import { POST as signOutPost } from "@/app/api/auth/sign-out/route";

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

describe("POST /api/auth/sign-in and POST /api/auth/sign-out", () => {
  let validPasswordHash = "";

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-15T12:00:00.000Z"));
    Object.assign(process.env, TEST_ENV);
    delete process.env.TRUSTED_IP_HEADER;
    resetSignInThrottle();
    resetIpRateLimitStore();

    if (!validPasswordHash) {
      validPasswordHash = await passwordHelpers.hashPassword("weak");
    }

    state.users = [
      {
        id: "user-1",
        memberId: "member-1",
        email: "amy@example.com",
        passwordHash: validPasswordHash,
        emailVerifiedAt: null,
        status: "ACTIVE",
        failedLogins: 0,
        lockedUntil: null,
        deletionScheduledAt: null,
      },
      {
        id: "user-oauth",
        memberId: "member-2",
        email: "oauth@example.com",
        passwordHash: null,
        emailVerifiedAt: new Date("2026-12-01T00:00:00.000Z"),
        status: "ACTIVE",
        failedLogins: 0,
        lockedUntil: null,
        deletionScheduledAt: null,
      },
      {
        id: "user-banned",
        memberId: "member-3",
        email: "banned@example.com",
        passwordHash: validPasswordHash,
        emailVerifiedAt: new Date("2026-12-01T00:00:00.000Z"),
        status: "BANNED",
        failedLogins: 0,
        lockedUntil: null,
        deletionScheduledAt: null,
      },
      {
        id: "user-deleted",
        memberId: "member-4",
        email: "deleted@example.com",
        passwordHash: validPasswordHash,
        emailVerifiedAt: new Date("2026-12-01T00:00:00.000Z"),
        status: "ACTIVE",
        failedLogins: 0,
        lockedUntil: null,
        deletionScheduledAt: new Date("2026-12-10T00:00:00.000Z"),
      },
    ];
    state.sessions = [];
    state.cookies.clear();
    state.afterCallbacks = [];
    state.sendMailMock.mockReset();
    state.sendMailMock.mockResolvedValue({ messageId: "<lock-1@example.test>" });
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

  it("Signs in unverified and verified accounts with lenient password, resets counters, stores hashed session, and sets cookie flags", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    state.users[0]!.failedLogins = 3;

    const res = await signInPost(
      makePost("/api/auth/sign-in", {
        email: "  AMY@Example.COM ",
        password: "  weak ",
      }),
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(state.users[0]?.failedLogins).toBe(0);
    expect(state.users[0]?.lockedUntil).toBeNull();

    const setCookie = res.headers.get("set-cookie") ?? "";
    expect(setCookie).toContain(`${MEMBER_SESSION_COOKIE_NAME}=`);
    expect(setCookie).toContain("HttpOnly");
    expect(setCookie).toContain("Secure");
    expect(setCookie.toLowerCase()).toContain("samesite=lax");
    expect(setCookie).toContain(`Max-Age=${MEMBER_SESSION_MAX_AGE_SECONDS}`);

    const rawToken = setCookie.match(
      new RegExp(`${MEMBER_SESSION_COOKIE_NAME}=([^;]+)`),
    )?.[1] ?? "";
    expect(state.sessions).toHaveLength(1);
    expect(state.sessions[0]?.tokenHash).toBe(hashSessionToken(rawToken));
    expect(state.sessions[0]?.tokenHash).not.toBe(rawToken);

    const logs = infoSpy.mock.calls.flat().join("\n");
    expect(logs).toContain("[auth] sign-in outcome=OK");
    expect(logs).not.toContain("amy@example.com");
    expect(logs).not.toContain("weak");
    expect(logs).not.toContain(rawToken);
    expect(logs).not.toContain("user-1");
  });

  it("Increments failedLogins on wrong passwords, locks for 1 hour on 5th with one lock email, ignores attempts during lock, and resets on expiry", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    for (let attempt = 1; attempt < MEMBER_SIGNIN_MAX_ATTEMPTS; attempt += 1) {
      const wrong = await signInPost(
        makePost("/api/auth/sign-in", {
          email: "amy@example.com",
          password: "wrong-password",
        }),
      );
      expect(wrong.status).toBe(401);
      expect(await wrong.json()).toEqual({
        code: "INVALID_CREDENTIALS",
        error: authCopy.errors.invalidCredentials,
      });
      expect(state.users[0]?.failedLogins).toBe(attempt);
      expect(state.users[0]?.lockedUntil).toBeNull();
      expect(state.afterCallbacks).toHaveLength(0);
    }

    // 5th wrong password locks for 1 hour and schedules 1 lock email.
    const lockStart = new Date("2026-12-15T12:00:00.000Z");
    const fifth = await signInPost(
      makePost("/api/auth/sign-in", {
        email: "amy@example.com",
        password: "wrong-password",
      }),
    );
    expect(fifth.status).toBe(429);
    expect(fifth.headers.get("retry-after")).toBe("3600");
    expect(await fifth.json()).toEqual({
      code: "RATE_LIMITED",
      error: authCopy.errors.rateLimited,
    });
    expect(state.users[0]?.failedLogins).toBe(5);
    expect(state.users[0]?.lockedUntil).toEqual(
      new Date(lockStart.getTime() + MEMBER_SIGNIN_LOCK_MS),
    );
    expect(state.afterCallbacks).toHaveLength(1);

    await state.afterCallbacks[0]!();
    expect(state.sendMailMock).toHaveBeenCalledTimes(1);
    const mail = state.sendMailMock.mock.calls[0]?.[0] as {
      to: string;
      subject: string;
      text: string;
    };
    expect(mail.to).toBe("amy@example.com");
    expect(mail.subject).toBe(authCopy.lockEmail.subject);
    expect(mail.text).toContain(`${TEST_ENV.APP_URL}/auth#reset-password`);

    // Further attempts during lock (even with correct password!) refuse without extending lock or sending another email.
    vi.setSystemTime(new Date(lockStart.getTime() + 10 * 60 * 1000));
    const duringLock = await signInPost(
      makePost("/api/auth/sign-in", {
        email: "amy@example.com",
        password: "weak",
      }),
    );
    expect(duringLock.status).toBe(429);
    expect(duringLock.headers.get("retry-after")).toBe("3000");
    expect(state.users[0]?.lockedUntil).toEqual(
      new Date(lockStart.getTime() + MEMBER_SIGNIN_LOCK_MS),
    );
    expect(state.afterCallbacks).toHaveLength(1);
    expect(state.sendMailMock).toHaveBeenCalledTimes(1);

    // After lock expires: resets failedLogins and lockedUntil and allows valid sign-in.
    vi.setSystemTime(new Date(lockStart.getTime() + MEMBER_SIGNIN_LOCK_MS + 1000));
    const afterExpiry = await signInPost(
      makePost("/api/auth/sign-in", {
        email: "amy@example.com",
        password: "weak",
      }),
    );
    expect(afterExpiry.status).toBe(200);
    expect(state.users[0]?.failedLogins).toBe(0);
    expect(state.users[0]?.lockedUntil).toBeNull();
    expect(state.sessions).toHaveLength(1);

    const logs = infoSpy.mock.calls.flat().join("\n");
    expect(logs).toContain("[auth] sign-in outcome=INVALID_CREDENTIALS");
    expect(logs).toContain("[auth] sign-in outcome=RATE_LIMITED");
    expect(logs).not.toContain("amy@example.com");
    expect(logs).not.toContain("wrong-password");
  });

  it("Runs dummy Argon2id verification and returns identical INVALID_CREDENTIALS for unknown, passwordless, banned, and deletion-scheduled accounts", async () => {
    const dummySpy = vi.spyOn(passwordHelpers, "verifyDummyPassword");

    for (const email of [
      "missing@example.com",
      "oauth@example.com",
      "banned@example.com",
      "deleted@example.com",
    ]) {
      const res = await signInPost(
        makePost("/api/auth/sign-in", {
          email,
          password: "weak",
        }),
      );
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({
        code: "INVALID_CREDENTIALS",
        error: authCopy.errors.invalidCredentials,
      });
    }

    expect(dummySpy).toHaveBeenCalledTimes(4);
    expect(state.sessions).toHaveLength(0);
    expect(state.afterCallbacks).toHaveLength(0);
  });

  it("Enforces Origin, IP rate limit, and safe sign-out revoking only the current session", async () => {
    const badOrigin = await signInPost(
      new Request("http://localhost:3000/api/auth/sign-in", {
        method: "POST",
        headers: {
          Origin: "https://evil.example",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ email: "amy@example.com", password: "weak" }),
      }),
    );
    expect(badOrigin.status).toBe(403);

    // Create two device sessions.
    const tokenDeviceA = "device-a-token-12345";
    const tokenDeviceB = "device-b-token-67890";
    state.sessions.push(
      {
        id: "sess-a",
        userId: "user-1",
        tokenHash: hashSessionToken(tokenDeviceA),
        expiresAt: new Date("2027-01-15T00:00:00.000Z"),
        revokedAt: null,
      },
      {
        id: "sess-b",
        userId: "user-1",
        tokenHash: hashSessionToken(tokenDeviceB),
        expiresAt: new Date("2027-01-15T00:00:00.000Z"),
        revokedAt: null,
      },
    );
    state.cookies.set(MEMBER_SESSION_COOKIE_NAME, tokenDeviceA);

    const outBadOrigin = await signOutPost(
      new Request("http://localhost:3000/api/auth/sign-out", {
        method: "POST",
        headers: { Origin: "https://evil.example" },
      }),
    );
    expect(outBadOrigin.status).toBe(403);

    // First sign-out revokes Device A only and clears cookie.
    const out1 = await signOutPost(makePost("/api/auth/sign-out"));
    expect(out1.status).toBe(200);
    expect(await out1.json()).toEqual({ ok: true });
    expect(state.sessions[0]?.revokedAt).toBeInstanceOf(Date);
    expect(state.sessions[1]?.revokedAt).toBeNull();
    const clearHeader = out1.headers.get("set-cookie") ?? "";
    expect(clearHeader).toContain(`${MEMBER_SESSION_COOKIE_NAME}=`);
    expect(clearHeader).toContain("Max-Age=0");
    expect(clearHeader).toContain("HttpOnly");
    expect(clearHeader).toContain("Secure");

    // Second sign-out is idempotent and succeeds cleanly.
    const out2 = await signOutPost(makePost("/api/auth/sign-out"));
    expect(out2.status).toBe(200);
    expect(state.sessions[1]?.revokedAt).toBeNull();

    // Exhaust IP rate limit on sign-in.
    for (let i = 0; i < IP_RATE_LIMIT_MAX_ATTEMPTS; i += 1) {
      await signInPost(
        makePost("/api/auth/sign-in", {
          email: "missing@example.com",
          password: "weak",
        }),
      );
    }
    const ipBlocked = await signInPost(
      makePost("/api/auth/sign-in", {
        email: "amy@example.com",
        password: "weak",
      }),
    );
    expect(ipBlocked.status).toBe(429);
    expect(Number(ipBlocked.headers.get("retry-after"))).toBeGreaterThan(0);
  });
  it("returns identical status, body and header shapes for known and unknown failure sequences", async () => {
    for(let attempt=0;attempt<7;attempt++) {
      const results=[];
      for(const email of ["amy@example.com","missing@example.com"]) {
        const response=await signInPost(makePost("/api/auth/sign-in",{email,password:"wrong-password"}));
        results.push({status:response.status,body:await response.json(),retry:response.headers.get("retry-after"),keys:[...response.headers.keys()]});
      }
      expect(results[0]).toEqual(results[1]);
      expect(results[0]!.status).toBe(attempt<4?401:429);
    }
    expect(state.afterCallbacks).toHaveLength(1);
  });

  it.each(["ban","deletion","lock","password"])("rechecks account eligibility when a concurrent %s happens before session creation", async change => {
    const delegate=vi.mocked(prisma.user.updateMany);
    const original=delegate.getMockImplementation()!;
    delegate.mockImplementationOnce(args=> {
      const user=state.users[0]!;
      if(change==="ban") user.status="BANNED";
      if(change==="deletion") user.deletionScheduledAt=new Date();
      if(change==="lock") user.lockedUntil=new Date(Date.now()+3600_000);
      if(change==="password") user.passwordHash="changed-hash";
      return original(args);
    });
    const response=await signInPost(makePost("/api/auth/sign-in",{email:"amy@example.com",password:"weak"}));
    expect(response.status).toBe(401);
    expect(state.sessions).toHaveLength(0);
  });

  it("keeps public throttle parity after memory reset while a real account stays locked", async () => {
    state.users[0]!.lockedUntil = new Date(Date.now() + MEMBER_SIGNIN_LOCK_MS);
    resetSignInThrottle();
    const dummy = vi.spyOn(passwordHelpers,"verifyDummyPassword");
    for(let attempt=0;attempt<5;attempt++) {
      const responses=[];
      for(const email of ["amy@example.com","missing@example.com"]) {
        const response=await signInPost(makePost("/api/auth/sign-in",{email,password:"weak"}));
        responses.push({status:response.status,body:await response.json(),retry:response.headers.get("retry-after")});
      }
      expect(responses[0]).toEqual(responses[1]);
      expect(responses[0]!.status).toBe(attempt<4?401:429);
    }
    expect(dummy).toHaveBeenCalledTimes(10);
    expect(state.sessions).toHaveLength(0);
    expect(state.afterCallbacks).toHaveLength(0);
  });

  it("rolls back cleared sign-in counters if the session write fails", async () => {
    state.users[0]!.failedLogins=3;
    vi.mocked(prisma.session.create).mockRejectedValueOnce(new Error("Session write failed"));
    vi.spyOn(console,"error").mockImplementation(()=>{});
    const response=await signInPost(makePost("/api/auth/sign-in",{email:"amy@example.com",password:"weak"}));
    expect(response.status).toBe(500);
    expect(state.users[0]!.failedLogins).toBe(3);
    expect(state.sessions).toHaveLength(0);
  });

});
