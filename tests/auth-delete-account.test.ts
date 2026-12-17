// no database
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authCopy } from "@/content/auth-copy";
import {
  executeDeleteAccount,
  type DeleteAccountDbClient,
} from "@/server/auth/delete-account";
import {
  getCurrentUser,
  type SessionLookupDbClient,
} from "@/server/auth/get-current-user";
import { hashPassword } from "@/server/auth/passwords";
import {
  purgeExpiredAccounts,
  type PurgeAccountsDbClient,
} from "@/server/auth/purge-accounts";
import { MEMBER_SESSION_COOKIE_NAME } from "@/server/auth/session";
import {
  executeMemberSignIn,
  type SignInDbClient,
} from "@/server/auth/sign-in";
import { hashSessionToken } from "@/server/auth/tokens";
import { recordIpFailedAttempt, resetIpRateLimitStore } from "@/server/security/rate-limit";

const TEST_ENV = {
  APP_URL: "http://localhost:3000",
  DATABASE_URL: "postgresql://postgres:fake@localhost:5432/clufit",
  DIRECT_URL: "postgresql://postgres:fake@localhost:5432/clufit",
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_SECURE: "false",
  SMTP_USER: "mailer@example.test",
  SMTP_PASSWORD: "smtp-test-password-never-logged",
  SMTP_FROM: "Clufit <no-reply@example.test>",
  OTP_PEPPER: "0123456789abcdef0123456789abcdef",
  SESSION_SECRET: "fedcba9876543210fedcba9876543210",
  ACCOUNT_DELETION_GRACE_DAYS: "30",
  CRON_SECRET: "cron-secret-value-for-tests",
};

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
  deleteAfter: Date | null;
}

interface FakeSessionRow {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  revokedAt: Date | null;
}

interface FakeAuxRow {
  id: string;
  userId: string;
}

interface FakeMemberRow {
  id: string;
  memberNumber: string;
}

interface FakePaymentRow {
  id: string;
  memberId: string;
  amount: number;
}

interface FakeStore {
  users: FakeUserRow[];
  sessions: FakeSessionRow[];
  verificationCodes: FakeAuxRow[];
  resetTokens: FakeAuxRow[];
  oauthIdentities: FakeAuxRow[];
  members: FakeMemberRow[];
  payments: FakePaymentRow[];
}

function createFakeDb(initial: Partial<FakeStore> = {}) {
  const store: FakeStore = {
    users: (initial.users ?? []).map((u) => ({ ...u })),
    sessions: (initial.sessions ?? []).map((s) => ({ ...s })),
    verificationCodes: (initial.verificationCodes ?? []).map((v) => ({ ...v })),
    resetTokens: (initial.resetTokens ?? []).map((r) => ({ ...r })),
    oauthIdentities: (initial.oauthIdentities ?? []).map((o) => ({ ...o })),
    members: (initial.members ?? []).map((m) => ({ ...m })),
    payments: (initial.payments ?? []).map((p) => ({ ...p })),
  };

  let failUserId: string | null = null;

  function makeClient(state: FakeStore) {
    return {
      user: {
        findUnique: vi.fn(
          async ({ where }: { where: { id?: string; email?: string } }) => {
            const found = state.users.find(
              (u) =>
                (where.id !== undefined && u.id === where.id) ||
                (where.email !== undefined && u.email === where.email),
            );
            return found ? { ...found } : null;
          },
        ),
        findMany: vi.fn(
          async ({
            where,
          }: {
            where?: { deleteAfter?: { not?: null; lte?: Date } };
          }) => {
            return state.users
              .filter((u) => {
                if (where?.deleteAfter?.not === null && u.deleteAfter === null) {
                  return false;
                }
                if (
                  where?.deleteAfter?.lte &&
                  (!u.deleteAfter || u.deleteAfter > where.deleteAfter.lte)
                ) {
                  return false;
                }
                return true;
              })
              .map((u) => ({ ...u }));
          },
        ),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string };
            data: Record<string, unknown>;
          }) => {
            const target = state.users.find((u) => u.id === where.id);
            if (!target) {
              throw new Error("User not found");
            }
            if (
              typeof data.failedLogins === "object" &&
              data.failedLogins !== null &&
              "increment" in data.failedLogins
            ) {
              target.failedLogins += (
                data.failedLogins as { increment: number }
              ).increment;
            } else if (data.failedLogins !== undefined) {
              target.failedLogins = data.failedLogins as number;
            }
            if ("lockedUntil" in data) {
              target.lockedUntil = data.lockedUntil as Date | null;
            }
            return { ...target };
          },
        ),
        updateMany: vi.fn(
          async ({
            where,
            data,
          }: {
            where: {
              id?: string;
              deletionScheduledAt?: null;
              OR?: Array<{ lockedUntil?: null | { lte: Date } }>;
            };
            data: Partial<FakeUserRow>;
          }) => {
            let count = 0;
            for (const row of state.users) {
              if (where.id !== undefined && row.id !== where.id) continue;
              if (
                where.deletionScheduledAt === null &&
                row.deletionScheduledAt !== null
              ) {
                continue;
              }
              if (where.OR) {
                const matchesOr = where.OR.some((clause) => {
                  if (clause.lockedUntil === null) {
                    return row.lockedUntil === null;
                  }
                  if (clause.lockedUntil && "lte" in clause.lockedUntil) {
                    return (
                      row.lockedUntil !== null &&
                      row.lockedUntil <= clause.lockedUntil.lte
                    );
                  }
                  return false;
                });
                if (!matchesOr) continue;
              }
              Object.assign(row, data);
              count += 1;
            }
            return { count };
          },
        ),
        delete: vi.fn(async ({ where }: { where: { id: string } }) => {
          if (failUserId === where.id) {
            throw new Error("Simulated delete failure");
          }
          const idx = state.users.findIndex((u) => u.id === where.id);
          if (idx === -1) {
            throw new Error("User not found");
          }
          const [removed] = state.users.splice(idx, 1);
          return removed;
        }),
      },
      session: {
        findUnique: vi.fn(
          async ({ where }: { where: { tokenHash: string } }) => {
            const session = state.sessions.find(
              (s) => s.tokenHash === where.tokenHash,
            );
            if (!session) return null;
            const user = state.users.find((u) => u.id === session.userId);
            if (!user) return null;
            return { ...session, user: { ...user } };
          },
        ),
        updateMany: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { userId: string; revokedAt?: null };
            data: { revokedAt: Date };
          }) => {
            let count = 0;
            for (const row of state.sessions) {
              if (row.userId !== where.userId) continue;
              if (where.revokedAt === null && row.revokedAt !== null) continue;
              row.revokedAt = data.revokedAt;
              count += 1;
            }
            return { count };
          },
        ),
        deleteMany: vi.fn(async ({ where }: { where: { userId: string } }) => {
          const before = state.sessions.length;
          state.sessions = state.sessions.filter((r) => r.userId !== where.userId);
          return { count: before - state.sessions.length };
        }),
      },
      emailVerificationCode: {
        deleteMany: vi.fn(async ({ where }: { where: { userId: string } }) => {
          const before = state.verificationCodes.length;
          state.verificationCodes = state.verificationCodes.filter(
            (r) => r.userId !== where.userId,
          );
          return { count: before - state.verificationCodes.length };
        }),
      },
      passwordResetToken: {
        deleteMany: vi.fn(async ({ where }: { where: { userId: string } }) => {
          const before = state.resetTokens.length;
          state.resetTokens = state.resetTokens.filter(
            (r) => r.userId !== where.userId,
          );
          return { count: before - state.resetTokens.length };
        }),
      },
      oAuthIdentity: {
        deleteMany: vi.fn(async ({ where }: { where: { userId: string } }) => {
          const before = state.oauthIdentities.length;
          state.oauthIdentities = state.oauthIdentities.filter(
            (r) => r.userId !== where.userId,
          );
          return { count: before - state.oauthIdentities.length };
        }),
      },
      $transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
        const snapshot: FakeStore = {
          users: state.users.map((u) => ({ ...u })),
          sessions: state.sessions.map((s) => ({ ...s })),
          verificationCodes: state.verificationCodes.map((v) => ({ ...v })),
          resetTokens: state.resetTokens.map((r) => ({ ...r })),
          oauthIdentities: state.oauthIdentities.map((o) => ({ ...o })),
          members: state.members.map((m) => ({ ...m })),
          payments: state.payments.map((p) => ({ ...p })),
        };
        const txClient = makeClient(snapshot);
        const result = await callback(txClient);
        state.users = snapshot.users;
        state.sessions = snapshot.sessions;
        state.verificationCodes = snapshot.verificationCodes;
        state.resetTokens = snapshot.resetTokens;
        state.oauthIdentities = snapshot.oauthIdentities;
        return result;
      }),
    };
  }

  return {
    db: makeClient(store),
    store,
    setFailUserId: (id: string | null) => {
      failUserId = id;
    },
  };
}

describe("Account deletion scheduling and purge (no database)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    Object.assign(process.env, TEST_ENV);
    resetIpRateLimitStore();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("handles wrong email without writes, passwordless accounts, scheduling, idempotency, and safe logs", async () => {
    const now = new Date("2026-12-16T00:00:00.000Z");
    const passwordHash = await hashPassword("MemberPass1!");
    const { db, store } = createFakeDb({
      users: [
        {
          id: "u-del",
          memberId: "m-1",
          email: "member@example.test",
          passwordHash,
          emailVerifiedAt: new Date("2026-12-01T00:00:00.000Z"),
          status: "ACTIVE",
          failedLogins: 0,
          lockedUntil: null,
          deletionScheduledAt: null,
          deleteAfter: null,
        },
        {
          id: "u-oauth-only",
          memberId: "m-2",
          email: "oauth@example.test",
          passwordHash: null,
          emailVerifiedAt: new Date("2026-12-01T00:00:00.000Z"),
          status: "ACTIVE",
          failedLogins: 0,
          lockedUntil: null,
          deletionScheduledAt: null,
          deleteAfter: null,
        },
      ],
      sessions: [
        {
          id: "s-1",
          userId: "u-del",
          tokenHash: hashSessionToken("raw-sess-1"),
          expiresAt: new Date("2027-01-15T00:00:00.000Z"),
          revokedAt: null,
        },
        {
          id: "s-2",
          userId: "u-del",
          tokenHash: hashSessionToken("raw-sess-2"),
          expiresAt: new Date("2027-01-15T00:00:00.000Z"),
          revokedAt: null,
        },
      ],
    });

    const sentEmails: Array<{ to: string; subject: string }> = [];
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);

    const before = structuredClone(store);
    const wrong = await executeDeleteAccount("u-del", {email:"wrong@example.test"}, "203.0.113.20", {
      db: db as unknown as DeleteAccountDbClient, now, graceDays:30,
      sendBackgroundEmail: mail => { sentEmails.push({to:mail.to,subject:mail.subject}); }
    });
    expect(wrong).toEqual({kind:"invalid-confirmation",code:"INVALID_CONFIRMATION",status:400,message:authCopy.errors.invalidConfirmation});
    expect(store).toEqual(before);
    expect(sentEmails).toHaveLength(0);
    const noPass = await executeDeleteAccount("u-oauth-only", {email:" OAUTH@Example.Test "}, "203.0.113.21", {
      db: db as unknown as DeleteAccountDbClient, now, graceDays:30,sendBackgroundEmail:()=>undefined
    });
    expect(noPass).toEqual({kind:"scheduled",status:200});
    expect(store.users[1]?.deletionScheduledAt).toEqual(now);
    const afterLock = now;
    const scheduled = await executeDeleteAccount(
      "u-del",
      { email: " MEMBER@Example.Test " },
      "203.0.113.20",
      {
        db: db as unknown as DeleteAccountDbClient,
        now: afterLock,
        graceDays: 30,
        sendBackgroundEmail: (mail) => {
          sentEmails.push({ to: mail.to, subject: mail.subject });
        },
      },
    );
    expect(scheduled).toEqual({ kind: "scheduled", status: 200 });
    expect(store.users[0]?.deletionScheduledAt).toEqual(afterLock);
    expect(store.users[0]?.deleteAfter).toEqual(
      new Date(afterLock.getTime() + 30 * 24 * 60 * 60 * 1000),
    );
    expect(store.sessions.every((s) => s.revokedAt?.getTime() === afterLock.getTime())).toBe(
      true,
    );
    expect(sentEmails).toEqual([
      {
        to: "member@example.test",
        subject: authCopy.deletionScheduledEmail.subject,
      },
    ]);

    // Idempotent second call does not move dates or send a second email.
    const later = new Date(afterLock.getTime() + 5 * 60 * 1000);
    const secondCall = await executeDeleteAccount(
      "u-del",
      { email: " MEMBER@Example.Test " },
      "203.0.113.20",
      {
        db: db as unknown as DeleteAccountDbClient,
        now: later,
        graceDays: 30,
        sendBackgroundEmail: (mail) => {
          sentEmails.push({ to: mail.to, subject: mail.subject });
        },
      },
    );
    expect(secondCall).toEqual({ kind: "already-scheduled", status: 200 });
    expect(store.users[0]?.deletionScheduledAt).toEqual(afterLock);
    expect(sentEmails).toHaveLength(1);

    // Safe logs only.
    const logged = infoSpy.mock.calls.flat().join(" ");
    expect(logged).toContain("[auth] delete-account outcome=SCHEDULED");
    expect(logged).not.toContain("MemberPass1!");
    expect(logged).not.toContain("member@example.test");
    expect(logged).not.toContain("u-del");
  });

  it("refuses scheduled-deletion accounts in both getCurrentUser and executeMemberSignIn", async () => {
    const now = new Date("2026-12-16T00:00:00.000Z");
    const passwordHash = await hashPassword("MemberPass1!");
    const { db } = createFakeDb({
      users: [
        {
          id: "u-sched",
          memberId: "m-sched",
          email: "sched@example.test",
          passwordHash,
          emailVerifiedAt: now,
          status: "ACTIVE",
          failedLogins: 0,
          lockedUntil: null,
          deletionScheduledAt: now,
          deleteAfter: new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
        },
      ],
      sessions: [
        {
          id: "s-sched",
          userId: "u-sched",
          tokenHash: hashSessionToken("sched-cookie-token"),
          expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
          revokedAt: null,
        },
      ],
    });

    const currentUser = await getCurrentUser({
      cookieStore: {
        get: (name) =>
          name === MEMBER_SESSION_COOKIE_NAME
            ? { value: "sched-cookie-token" }
            : undefined,
      },
      db: db as unknown as SessionLookupDbClient,
      now,
    });
    expect(currentUser).toBeNull();

    const signInResult = await executeMemberSignIn(
      { email: "sched@example.test", password: "MemberPass1!" },
      "203.0.113.21",
      { db: db as unknown as SignInDbClient, now },
    );
    expect(signInResult).toEqual({
      kind: "invalid-credentials",
      code: "INVALID_CREDENTIALS",
      status: 401,
      message: authCopy.errors.invalidCredentials,
    });
  });

  it("purges only accounts past deleteAfter, keeps Member and payments, and isolates per-user failures", async () => {
    const now = new Date("2026-12-16T00:00:00.000Z");
    const { db, store, setFailUserId } = createFakeDb({
      members: [
        { id: "m-due", memberNumber: "100001" },
        { id: "m-fail", memberNumber: "100002" },
        { id: "m-future", memberNumber: "100003" },
      ],
      payments: [
        { id: "pay-1", memberId: "m-due", amount: 15000 },
        { id: "pay-2", memberId: "m-fail", amount: 20000 },
      ],
      users: [
        {
          id: "u-due",
          memberId: "m-due",
          email: "due@example.test",
          passwordHash: "h1",
          emailVerifiedAt: null,
          status: "ACTIVE",
          failedLogins: 0,
          lockedUntil: null,
          deletionScheduledAt: new Date("2026-11-01T00:00:00.000Z"),
          deleteAfter: new Date("2026-12-01T00:00:00.000Z"),
        },
        {
          id: "u-fail",
          memberId: "m-fail",
          email: "fail@example.test",
          passwordHash: "h2",
          emailVerifiedAt: null,
          status: "ACTIVE",
          failedLogins: 0,
          lockedUntil: null,
          deletionScheduledAt: new Date("2026-11-01T00:00:00.000Z"),
          deleteAfter: new Date("2026-12-01T00:00:00.000Z"),
        },
        {
          id: "u-future",
          memberId: "m-future",
          email: "future@example.test",
          passwordHash: "h3",
          emailVerifiedAt: null,
          status: "ACTIVE",
          failedLogins: 0,
          lockedUntil: null,
          deletionScheduledAt: now,
          deleteAfter: new Date("2027-01-15T00:00:00.000Z"),
        },
      ],
      sessions: [{ id: "s-due", userId: "u-due", tokenHash: "th1", expiresAt: now, revokedAt: now }],
      verificationCodes: [{ id: "vc-due", userId: "u-due" }],
      resetTokens: [{ id: "rt-due", userId: "u-due" }],
      oauthIdentities: [{ id: "oa-due", userId: "u-due" }],
    });

    setFailUserId("u-fail");
    const result = await purgeExpiredAccounts({
      db: db as unknown as PurgeAccountsDbClient,
      now,
    });

    expect(result).toEqual({ found: 2, purged: 1, failed: 1 });
    expect(store.users.map((u) => u.id)).toEqual(["u-fail", "u-future"]);
    expect(store.sessions).toHaveLength(0);
    expect(store.verificationCodes).toHaveLength(0);
    expect(store.resetTokens).toHaveLength(0);
    expect(store.oauthIdentities).toHaveLength(0);
    // Gym Member and Payment records remain untouched.
    expect(store.members).toHaveLength(3);
    expect(store.payments).toHaveLength(2);
  });

  it("refuses cross-origin requests on POST /api/auth/delete-account and missing/wrong secret on POST /api/cron/purge-accounts", async () => {
    const deleteRoute = await import("@/app/api/auth/delete-account/route");
    const crossOriginRes = await deleteRoute.POST(
      new Request("http://localhost:3000/api/auth/delete-account", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Origin: "https://evil.example.com",
        },
        body: JSON.stringify({ email: " MEMBER@Example.Test " }),
      }),
    );
    expect(crossOriginRes.status).toBe(403);

    const purgeRoute = await import("@/app/api/cron/purge-accounts/route");
    const missingAuth = await purgeRoute.POST(
      new Request("http://localhost:3000/api/cron/purge-accounts", {
        method: "POST",
      }),
    );
    expect(missingAuth.status).toBe(401);

    const wrongAuth = await purgeRoute.POST(
      new Request("http://localhost:3000/api/cron/purge-accounts", {
        method: "POST",
        headers: {
          Authorization: "Bearer wrong-secret",
        },
      }),
    );
    expect(wrongAuth.status).toBe(401);
  });
  it("preserves route authentication, error boundary, IP limiting and cookie clearing", async () => {
    const now = new Date("2026-12-16T00:00:00Z");
    const { db, store } = createFakeDb({users:[{id:"route-user",memberId:"route-member",email:"member@example.test",passwordHash:null,emailVerifiedAt:null,status:"ACTIVE",failedLogins:3,lockedUntil:null,deletionScheduledAt:null,deleteAfter:null}],sessions:[]});
    const auth = await import("@/server/auth/get-current-user");
    const service = await import("@/server/auth/delete-account");
    const original = service.executeDeleteAccount;
    const send = vi.fn();
    vi.spyOn(service,"executeDeleteAccount").mockImplementation((id,body,ip)=>original(id,body,ip,{db:db as unknown as DeleteAccountDbClient,now,graceDays:30,sendBackgroundEmail:send}));
    const current = vi.spyOn(auth,"getCurrentUser").mockResolvedValue(null);
    const {POST} = await import("@/app/api/auth/delete-account/route");
    const request=()=>new Request("http://localhost:3000/api/auth/delete-account",{method:"POST",headers:{Origin:"http://localhost:3000","Content-Type":"application/json"},body:JSON.stringify({email:" MEMBER@Example.Test "})});
    expect((await POST(request())).status).toBe(401);
    current.mockRejectedValueOnce(new Error("lookup failed"));
    expect((await POST(request())).status).toBe(500);
    current.mockResolvedValue({userId:"route-user",memberId:"route-member",email:"member@example.test",emailVerified:false});
    const response=await POST(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain(MEMBER_SESSION_COOKIE_NAME+"=");
    expect(response.headers.get("set-cookie")).toContain("Max-Age=0");
    expect(send).toHaveBeenCalledTimes(1);
    expect(store.users[0]?.failedLogins).toBe(3);
    for (let attempt = 0; attempt < 20; attempt += 1) recordIpFailedAttempt("unknown");
    const blockedRequest = request();
    const parseBody = vi.spyOn(blockedRequest, "json");
    const blocked = await POST(blockedRequest);
    expect(blocked.status).toBe(429);
    expect(await blocked.json()).toEqual({code:"RATE_LIMITED",error:authCopy.errors.rateLimited});
    expect(Number(blocked.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(parseBody).not.toHaveBeenCalled();
  });

});
