// no database
import { createHash } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "@/server/db/client";
import { authCopy } from "@/content/auth-copy";
import {
  MEMBER_SESSION_COOKIE_NAME,
  MEMBER_SESSION_MAX_AGE_SECONDS,
} from "@/server/auth/session";
import {
  MEMBER_SIGNUP_LOCK_MS,
  MEMBER_SIGNUP_MAX_ATTEMPTS,
} from "@/server/auth/sign-up";
import { hashSessionToken } from "@/server/auth/tokens";
import {
  IP_RATE_LIMIT_MAX_ATTEMPTS,
  resetAccountCodeIssuanceStore,
  resetIpRateLimitStore,
} from "@/server/security/rate-limit";

interface FakeMemberRecord {
  id: string;
  gymId: string;
  memberNumber: string;
  phone: string;
  email: string | null;
}

interface FakeUserRecord {
  id: string;
  memberId: string;
  email: string;
  fullName: string;
  passwordHash: string | null;
  privacyAcceptedAt: Date;
  emailVerifiedAt: Date | null;
}

interface FakeAttemptRecord {
  gymId: string;
  memberNumber: string;
  failedAttempts: number;
  lockedUntil: Date | null;
  windowStart: Date;
}

interface FakeSessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
}

const state = vi.hoisted(() => ({
  gyms: [{ id: "seed-gym-clufit", createdAt: new Date("2026-01-01T00:00:00.000Z") }],
  members: [] as FakeMemberRecord[],
  users: [] as FakeUserRecord[],
  attempts: [] as FakeAttemptRecord[],
  sessions: [] as FakeSessionRecord[],
  simulateUniqueViolation: false,
  afterCallbacks: [] as Array<() => Promise<void> | void>,
  sendMailMock: vi.fn(),
  createTransportMock: vi.fn(),
}));

function resetFakeDatabase() {
  state.members = [
    {
      id: "member-1",
      gymId: "seed-gym-clufit",
      memberNumber: "100001",
      phone: "+2348000000001",
      email: "member1@example.com",
    },
    {
      id: "member-2",
      gymId: "seed-gym-clufit",
      memberNumber: "100002",
      phone: "+2348000000002",
      email: "member2@example.com",
    },
  ];
  state.users = [];
  state.attempts = [];
  state.sessions = [];
  state.simulateUniqueViolation = false;
  state.afterCallbacks = [];
}

vi.mock("@/server/db/client", () => {
  let queue: Promise<void> = Promise.resolve();
  const tx = {
    user: {
      create: vi.fn(async ({ data }: { data: Omit<FakeUserRecord, "id"> }) => {
        if (
          state.simulateUniqueViolation ||
          state.users.some(
            (u) => u.memberId === data.memberId || u.email === data.email,
          )
        ) {
          throw Object.assign(new Error("Unique violation"), { code: "P2002" });
        }
        const record: FakeUserRecord = {
          id: `user-${state.users.length + 1}`,
          ...data,
        };
        state.users.push(record);
        return { id: record.id };
      }),
    },
    session: {create: null as unknown as (args: {data: {userId: string;tokenHash: string;expiresAt: Date}}) => Promise<{id: string;expiresAt: Date}>},
    memberSignupAttempt: {
      upsert: null as unknown as (args: {where: {gymId_memberNumber: {gymId: string;memberNumber: string}};create: FakeAttemptRecord;update: Partial<Omit<FakeAttemptRecord,"failedAttempts">> & {failedAttempts?: number | {increment:number}}}) => Promise<FakeAttemptRecord>,
      update: null as unknown as (typeof updateAttempt),
      deleteMany: vi.fn(
        async ({ where }: { where: { gymId: string; memberNumber: string } }) => {
          state.attempts = state.attempts.filter(
            (a) =>
              !(
                a.gymId === where.gymId &&
                a.memberNumber === where.memberNumber
              ),
          );
          return { count: 1 };
        },
      ),
    },
  };

  const updateAttempt = async ({where,data}: {where: {gymId_memberNumber: {gymId:string;memberNumber:string}};data: Partial<Omit<FakeAttemptRecord,"failedAttempts">> & {failedAttempts?: number | {increment:number}}}) => {
    const row=state.attempts.find(a=>a.gymId===where.gymId_memberNumber.gymId && a.memberNumber===where.gymId_memberNumber.memberNumber)!;
    const {failedAttempts,...rest}=data;Object.assign(row,rest);
    if(typeof failedAttempts === "object") row.failedAttempts+=failedAttempts.increment;
    else if(failedAttempts!==undefined) row.failedAttempts=failedAttempts;
    return {...row};
  };
  const db = {
    prisma: {
      gym: {
        findFirst: vi.fn(async () => state.gyms[0] ?? null),
      },
      member: {
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: { gymId_memberNumber: { gymId: string; memberNumber: string } };
          }) => {
            const found = state.members.find(
              (m) =>
                m.gymId === where.gymId_memberNumber.gymId &&
                m.memberNumber === where.gymId_memberNumber.memberNumber,
            );
            if (!found) return null;
            const account = state.users.find((u) => u.memberId === found.id);
            return {
              id: found.id,
              phone: found.phone,
              email: found.email,
              account: account ? { id: account.id } : null,
            };
          },
        ),
      },
      user: {
        findUnique: vi.fn(async ({ where }: { where: { email: string } }) => {
          const found = state.users.find((u) => u.email === where.email);
          return found ? { id: found.id } : null;
        }),
      },
      memberSignupAttempt: {
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: { gymId_memberNumber: { gymId: string; memberNumber: string } };
          }) => {
            return (
              state.attempts.find(
                (a) =>
                  a.gymId === where.gymId_memberNumber.gymId &&
                  a.memberNumber === where.gymId_memberNumber.memberNumber,
              ) ?? null
            );
          },
        ),
        upsert: vi.fn(
          async ({
            where,
            create,
            update,
          }: {
            where: { gymId_memberNumber: { gymId: string; memberNumber: string } };
            create: FakeAttemptRecord;
            update: Partial<Omit<FakeAttemptRecord, "gymId" | "memberNumber" | "failedAttempts">> & {failedAttempts?: number | {increment: number}};
          }) => {
            const index = state.attempts.findIndex(
              (a) =>
                a.gymId === where.gymId_memberNumber.gymId &&
                a.memberNumber === where.gymId_memberNumber.memberNumber,
            );
            if (index >= 0) {
              state.attempts[index] = {
                ...state.attempts[index],
                ...update,
                failedAttempts: typeof update.failedAttempts === "object" ? state.attempts[index]!.failedAttempts + update.failedAttempts.increment : update.failedAttempts ?? state.attempts[index]!.failedAttempts,
              };
              return state.attempts[index];
            }
            state.attempts.push(create);
            return create;
          },
        ),
      },
      session: {
        create: vi.fn(
          async ({
            data,
          }: {
            data: { userId: string; tokenHash: string; expiresAt: Date };
          }) => {
            const created: FakeSessionRecord = {
              id: `session-${state.sessions.length + 1}`,
              ...data,
            };
            state.sessions.push(created);
            return { id: created.id, expiresAt: created.expiresAt };
          },
        ),
      },
      $transaction: vi.fn(
        async <T,>(callback: (client: typeof tx) => Promise<T>): Promise<T> => {
          const previous = queue;
          let release!: () => void;
          queue = new Promise<void>(resolve => { release = resolve; });
          await previous;
          const usersSnapshot = state.users.map(r=>({...r}));
          const sessionsSnapshot = state.sessions.map(r=>({...r}));
          const attemptsSnapshot = state.attempts.map(r=>({...r}));
          try {
            return await callback(tx);
          } catch (error) {
            state.sessions = sessionsSnapshot;
            state.users = usersSnapshot;
            state.attempts = attemptsSnapshot;
            throw error;
          } finally { release(); }
        },
      ),
    },
  };
  tx.session.create = db.prisma.session.create;
  tx.memberSignupAttempt.upsert = db.prisma.memberSignupAttempt.upsert;
  tx.memberSignupAttempt.update = updateAttempt;
  return db;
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

import { POST } from "@/app/api/auth/sign-up/route";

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

function makeSignUpRequest(
  body: Record<string, unknown>,
  extraHeaders: Record<string, string> = {},
): Request {
  return new Request("http://localhost:3000/api/auth/sign-up", {
    method: "POST",
    headers: {
      Origin: "http://localhost:3000",
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
}

function makeNonBreachedFetchMock() {
  return vi.fn<typeof fetch>(async () =>
    new Response("00000000000000000000000000000000000:0\n", { status: 200 }),
  );
}

describe("POST /api/auth/sign-up", () => {
  beforeEach(() => {
    Object.assign(process.env, TEST_ENV);
    vi.stubEnv("ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL","false");
    vi.stubEnv("NODE_ENV","test");
    delete process.env.TRUSTED_IP_HEADER;
    resetFakeDatabase();
    resetIpRateLimitStore();
    resetAccountCodeIssuanceStore();
    state.sendMailMock.mockReset();
    state.sendMailMock.mockResolvedValue({ messageId: "<msg-1@example.test>" });
    state.createTransportMock.mockReset();
    state.createTransportMock.mockReturnValue({ sendMail: state.sendMailMock });
    vi.stubGlobal("fetch", makeNonBreachedFetchMock());
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    for (const key of Object.keys(TEST_ENV)) {
      delete process.env[key];
    }
    delete process.env.TRUSTED_IP_HEADER;
  });

  it("Matches normalized member email, stores hashed password/session, creates no code, and sends only welcome email in after()", async () => {
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});
    state.members[0]!.email = "ada.mcdonald@example.com";
    const plainPassword = "  Strong  Pass1!  ";

    const response = await POST(
      makeSignUpRequest({
        fullName: "  ada   mcDonald  ",
        email: "  ADA.MCDONALD@Example.COM ",
        memberNumber: "100001",
        password: plainPassword,
      }),
    );

    expect(response.status).toBe(201);
    const json = (await response.json()) as { ok?: boolean };
    expect(json).toEqual({ ok: true });

    expect(state.users).toHaveLength(1);
    const createdUser = state.users[0];
    expect(createdUser.email).toBe("ada.mcdonald@example.com");
    expect(createdUser.fullName).toBe("ada mcDonald");
    expect(createdUser.emailVerifiedAt).toBeNull();
    expect(createdUser.passwordHash).toContain("$argon2id$");
    expect(createdUser.passwordHash).not.toContain("Strong");

    // Verification code is NOT created during sign-up (sent on verification pop-up open instead).

    // Session cookie is HttpOnly, Secure, SameSite=Lax, and DB stores only the hash.
    const setCookieHeader = response.headers.get("set-cookie") ?? "";
    expect(setCookieHeader).toContain(`${MEMBER_SESSION_COOKIE_NAME}=`);
    expect(setCookieHeader).toContain("HttpOnly");
    expect(setCookieHeader).toContain("Secure");
    expect(setCookieHeader.toLowerCase()).toContain("samesite=lax");
    expect(setCookieHeader).toContain(`Max-Age=${MEMBER_SESSION_MAX_AGE_SECONDS}`);

    const rawTokenMatch = setCookieHeader.match(
      new RegExp(`${MEMBER_SESSION_COOKIE_NAME}=([^;]+)`),
    );
    const rawCookieToken = rawTokenMatch?.[1] ?? "";
    expect(rawCookieToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(state.sessions).toHaveLength(1);
    expect(state.sessions[0].tokenHash).toBe(hashSessionToken(rawCookieToken));
    expect(state.sessions[0].tokenHash).not.toBe(rawCookieToken);

    // Only welcome email is queued via after(), not run synchronously.
    expect(state.afterCallbacks).toHaveLength(1);
    expect(state.sendMailMock).not.toHaveBeenCalled();

    for (const cb of state.afterCallbacks) {
      await cb();
    }

    expect(state.sendMailMock).toHaveBeenCalledTimes(1);
    const welcomeMail = state.sendMailMock.mock.calls[0]?.[0] as {
      to: string;
      subject: string;
      text: string;
      html: string;
    };

    expect(welcomeMail.to).toBe("ada.mcdonald@example.com");
    expect(welcomeMail.subject).toBe(authCopy.welcomeEmail.subject);
    expect(welcomeMail.html).toContain(TEST_ENV.APP_URL);

    // Logs must never reveal password, raw token, pepper, or email address/body.
    const logs = infoSpy.mock.calls.flat().join(" ");
    expect(logs).not.toContain("ada.mcdonald@example.com");
    expect(logs).not.toContain(rawCookieToken);
    expect(logs).not.toContain("Strong");
    expect(logs).not.toContain(TEST_ENV.OTP_PEPPER);
    expect(logs).not.toContain(TEST_ENV.SESSION_SECRET);
  });

  it("Keeps the created account if background email delivery fails", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    state.sendMailMock.mockRejectedValue(
      Object.assign(new Error("SMTP rejected secret smtp-test-password-never-logged"), {
        code: "EAUTH",
      }),
    );

    const response = await POST(
      makeSignUpRequest({
        fullName: "Test Member One",
        email: "member1@example.com",
        memberNumber: "100001",
        password: "StrongPassword1!",
      }),
    );

    expect(response.status).toBe(201);
    for (const cb of state.afterCallbacks) {
      await cb();
    }

    expect(state.users).toHaveLength(1);
    const errorLogs = errorSpy.mock.calls.flat().join(" ");
    expect(errorLogs).toContain("outcome=failed");
    expect(errorLogs).not.toContain("member1@example.com");
    expect(errorLogs).not.toContain("smtp-test-password-never-logged");
  });

  it("Returns the exact same refusal for wrong number, wrong email, already registered member, and email taken", async () => {
    const wrongNumber = await POST(
      makeSignUpRequest({
        fullName: "Test Member",
        email: "new1@example.com",
        memberNumber: "999999",
        password: "StrongPassword1!",
      }),
    );

    const wrongEmail = await POST(
      makeSignUpRequest({
        fullName: "Test Member",
        email: "new2@example.com",
        memberNumber: "100001",
        password: "StrongPassword1!",
      }),
    );

    // Register member-1 first, then test duplicate member and duplicate email.
    state.users.push({
      id: "existing-user",
      memberId: "member-1",
      email: "taken@example.com",
      fullName: "Existing Member",
      passwordHash: "hash",
      privacyAcceptedAt: new Date(),
      emailVerifiedAt: null,
    });

    const alreadyRegistered = await POST(
      makeSignUpRequest({
        fullName: "Test Member",
        email: "fresh@example.com",
        memberNumber: "100001",
        password: "StrongPassword1!",
      }),
    );

    state.members[1]!.email = "taken@example.com";
    const emailTaken = await POST(
      makeSignUpRequest({
        fullName: "Test Member Two",
        email: "TAKEN@example.com",
        memberNumber: "100002",
        password: "StrongPassword1!",
      }),
    );

    for (const res of [wrongNumber, wrongEmail, alreadyRegistered, emailTaken]) {
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        code: "REFUSAL",
        error: authCopy.errors.signUpRefusal,
      });
    }
  });

  it("Counts refusals per memberNumber, blocks for 1 hour after 5 refusals without email, and resets on expiry and success", async () => {
    vi.useFakeTimers();
    const start = new Date("2026-12-15T10:00:00.000Z");
    vi.setSystemTime(start);

    for (let index = 0; index < MEMBER_SIGNUP_MAX_ATTEMPTS; index += 1) {
      const refusal = await POST(
        makeSignUpRequest({
          fullName: "Test Member One",
          email: "mismatch@example.com",
          memberNumber: "100001",
          password: "StrongPassword1!",
        }),
      );
      const blockedNow = index === MEMBER_SIGNUP_MAX_ATTEMPTS - 1;
      expect(refusal.status).toBe(blockedNow ? 429 : 400);
      expect(await refusal.json()).toEqual({
        code: blockedNow ? "RATE_LIMITED" : "REFUSAL",
        error: blockedNow ? authCopy.errors.rateLimited : authCopy.errors.signUpRefusal,
      });
      if (blockedNow) expect(refusal.headers.get("retry-after")).toBe("3600");
    }

    // 6th attempt is blocked for 1 hour even with the real matching email, and sends no email.
    const blocked = await POST(
      makeSignUpRequest({
        fullName: "Test Member One",
        email: "member1@example.com",
        memberNumber: "100001",
        password: "StrongPassword1!",
      }),
    );
    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBe(3600);
    expect(await blocked.json()).toEqual({
      code: "RATE_LIMITED",
      error: authCopy.errors.rateLimited,
    });
    expect(state.afterCallbacks).toHaveLength(0);

    // Advance past 1 hour: block resets and a matching sign-up succeeds and clears the attempt row.
    vi.setSystemTime(new Date(start.getTime() + MEMBER_SIGNUP_LOCK_MS));
    const recovered = await POST(
      makeSignUpRequest({
        fullName: "Test Member One",
        email: "member1@example.com",
        memberNumber: "100001",
        password: "StrongPassword1!",
      }),
    );
    expect(recovered.status).toBe(201);
    expect(state.attempts).toHaveLength(0);
  });

  it("Enforces the 20 failed attempts per IP limit with HTTP 429 and Retry-After", async () => {
    process.env.TRUSTED_IP_HEADER = "x-client-ip";

    for (let index = 0; index < IP_RATE_LIMIT_MAX_ATTEMPTS; index += 1) {
      const res = await POST(
        makeSignUpRequest(
          {
            fullName: "Test Member",
            email: `attempt${index}@example.com`,
            memberNumber: `9900${String(index).padStart(2, "0")}`,
            password: "StrongPassword1!",
          },
          { "x-client-ip": "198.51.100.55" },
        ),
      );
      expect(res.status).toBe(400);
    }

    const blocked = await POST(
      makeSignUpRequest(
        {
          fullName: "Test Member One",
          email: "member1@example.com",
          memberNumber: "100001",
          password: "StrongPassword1!",
        },
        { "x-client-ip": "198.51.100.55" },
      ),
    );

    expect(blocked.status).toBe(429);
    expect(Number(blocked.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await blocked.json()).toEqual({
      code: "RATE_LIMITED",
      error: authCopy.errors.rateLimited,
    });
  });

  it("Rejects breached passwords and fails open when the Pwned Passwords check fails", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const leakedPass = "Password123!";
    const suffix = createHash("sha1")
      .update(leakedPass, "utf8")
      .digest("hex")
      .toUpperCase()
      .slice(5);

    vi.stubGlobal(
      "fetch",
      vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(new Response(`${suffix}:5\n`, { status: 200 }))
        .mockRejectedValueOnce(new Error("Network timeout")),
    );

    const breachedResponse = await POST(
      makeSignUpRequest({
        fullName: "Test Member One",
        email: "member1@example.com",
        memberNumber: "100001",
        password: leakedPass,
      }),
    );
    expect(breachedResponse.status).toBe(400);
    expect(await breachedResponse.json()).toEqual({
      code: "BREACHED_PASSWORD",
      error: authCopy.errors.breachedPassword,
    });
    expect(state.users).toHaveLength(0);

    const failOpenResponse = await POST(
      makeSignUpRequest({
        fullName: "Test Member One",
        email: "member1@example.com",
        memberNumber: "100001",
        password: "SafeUniquePassword1!",
      }),
    );
    expect(failOpenResponse.status).toBe(201);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy.mock.calls.flat().join(" ")).not.toContain(
      "SafeUniquePassword1!",
    );
  });

  it("Rejects old letter-and-number passwords on the server with VALIDATION_ERROR", async () => {
    const response = await POST(
      makeSignUpRequest({
        fullName: "Test Member One",
        email: "member1@example.com",
        memberNumber: "100001",
        password: "strongpass8",
      }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      code: "VALIDATION_ERROR",
      error: authCopy.errors.passwordRequired,
    });
    expect(state.users).toHaveLength(0);
  });

  it("Rejects requests with a mismatched Origin header using FORBIDDEN code", async () => {
    const response = await POST(
      makeSignUpRequest(
        {
          fullName: "Test Member One",
          email: "member1@example.com",
          memberNumber: "100001",
          password: "StrongPassword1!",
        },
        { Origin: "https://evil.example.test" },
      ),
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({
      code: "FORBIDDEN",
      error: authCopy.errors.generic,
    });
  });
  it("rolls back the account if session creation fails and sends no welcome email", async () => {
    state.members[0]!.email="test@example.test";
    vi.mocked(prisma.session.create).mockRejectedValueOnce(new Error("Session write failed"));
    const response = await POST(makeSignUpRequest({
      fullName:"Test Member", email:"test@example.test", memberNumber:"100001", password:"SafePassword123!"
    }));
    expect(response.status).toBe(500);
    expect(state.users).toHaveLength(0);
    expect(state.sessions).toHaveLength(0);
    expect(state.afterCallbacks).toHaveLength(0);
  });

  it("atomically counts concurrent member-number refusals and returns 429 on the fifth", async () => {
    const responses = await Promise.all(Array.from({length:5},()=>POST(makeSignUpRequest({
      fullName:"Test Member", email:"test@example.test", memberNumber:"100001", password:"SafePassword123!"
    }))));
    expect(responses.map(r=>r.status).sort()).toEqual([400,400,400,400,429]);
    expect(state.attempts[0]!.failedAttempts).toBe(5);
    expect(state.attempts[0]!.lockedUntil).not.toBeNull();
    expect(state.users).toHaveLength(0);
  });

  it.each([false,true])("handles missing member email only with switch=%s and never writes Member", async allowed => {
    vi.stubEnv("ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL",String(allowed));
    state.members[0]!.email=null;
    const before=state.members.map(member=>({...member}));
    const response=await POST(makeSignUpRequest({fullName:"Test Member",email:"personal@example.test",memberNumber:"100001",password:"StrongPassword1!"}));
    expect(response.status).toBe(allowed?201:400);
    if(!allowed) expect(await response.json()).toEqual({code:"REFUSAL",error:authCopy.errors.signUpRefusal});
    else expect(state.users[0]!.email).toBe("personal@example.test");
    expect(state.members).toEqual(before);
  });
  it("never bypasses a mismatching stored email even when the development switch is enabled", async () => {
    vi.stubEnv("ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL","true");
    const response=await POST(makeSignUpRequest({fullName:"Test Member",email:"different@example.test",memberNumber:"100001",password:"StrongPassword1!"}));
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({code:"REFUSAL",error:authCopy.errors.signUpRefusal});
    expect(state.users).toHaveLength(0);
  });

});
