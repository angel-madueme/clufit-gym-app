// no database
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { authCopy } from "@/content/auth-copy";
import { hashResetToken } from "@/server/auth/codes";
import { verifyPassword } from "@/server/auth/passwords";
import {
  executeCheckResetToken,
  executeForgotPassword,
  executeResetPassword,
  type ResetPasswordDbClient,
} from "@/server/auth/reset-password";
import {
  buildClearedMemberSessionCookieOptions,
  MEMBER_SESSION_COOKIE_NAME,
} from "@/server/auth/session";
import {
  resetIpRateLimitStore,
  resetPasswordResetEmailStore,
} from "@/server/security/rate-limit";

const TEST_ENV = {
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
  APP_URL: "http://localhost:3000",
};

interface FakeUserRow {
  id: string;
  email: string;
  passwordHash: string | null;
  status: "ACTIVE" | "BANNED";
  deletionScheduledAt: Date | null;
  failedLogins: number;
  lockedUntil: Date | null;
}

interface FakeResetTokenRow {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: Date;
  usedAt: Date | null;
  createdAt: Date;
}

interface FakeSessionRow {
  id: string;
  userId: string;
  tokenHash: string;
  revokedAt: Date | null;
}

interface FakeStore {
  users: FakeUserRow[];
  tokens: FakeResetTokenRow[];
  sessions: FakeSessionRow[];
  nextId: number;
}

function createFakeDb(initial: {
  beforeTokenCreate?: () => Promise<void>;
  users?: FakeUserRow[];
  tokens?: FakeResetTokenRow[];
  sessions?: FakeSessionRow[];
}): { db: ResetPasswordDbClient; store: FakeStore } {
  const store: FakeStore = {
    users: (initial.users ?? []).map((u) => ({ ...u })),
    tokens: (initial.tokens ?? []).map((t) => ({ ...t })),
    sessions: (initial.sessions ?? []).map((s) => ({ ...s })),
    nextId: 1,
  };

  function makeClient(state: FakeStore): ResetPasswordDbClient {
    return {
      user: {
        findUnique: vi.fn(async ({ where }: { where: { email?: string; id?: string } }) => {
          const found = state.users.find(
            (u) =>
              (where.email !== undefined && u.email === where.email) ||
              (where.id !== undefined && u.id === where.id),
          );
          return found ? { ...found } : null;
        }),
        update: vi.fn(
          async ({
            where,
            data,
          }: {
            where: { id: string };
            data: Partial<FakeUserRow>;
          }) => {
            const target = state.users.find((u) => u.id === where.id);
            if (!target) {
              throw new Error("User not found");
            }
            Object.assign(target, data);
            return { ...target };
          },
        ),
      } as unknown as ResetPasswordDbClient["user"],
      passwordResetToken: {
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: { tokenHash?: string; id?: string };
          }) => {
            const token = state.tokens.find(
              (t) =>
                (where.tokenHash !== undefined && t.tokenHash === where.tokenHash) ||
                (where.id !== undefined && t.id === where.id),
            );
            if (!token) {
              return null;
            }
            const user = state.users.find((u) => u.id === token.userId);
            if (!user) {
              return null;
            }
            return {
              ...token,
              user: { ...user },
            };
          },
        ),
        create: vi.fn(
          async ({
            data,
          }: {
            data: { userId: string; tokenHash: string; expiresAt: Date };
          }) => {
            await initial.beforeTokenCreate?.();
            const row: FakeResetTokenRow = {
              id: `prt-${state.nextId++}`,
              userId: data.userId,
              tokenHash: data.tokenHash,
              expiresAt: data.expiresAt,
              usedAt: null,
              createdAt: new Date(),
            };
            state.tokens.push(row);
            return { ...row };
          },
        ),
        updateMany: vi.fn(
          async ({
            where,
            data,
          }: {
            where: {
              id?: string;
              userId?: string;
              usedAt?: null;
              expiresAt?: { gt: Date };
            };
            data: Partial<FakeResetTokenRow>;
          }) => {
            let count = 0;
            for (const row of state.tokens) {
              if (where.id !== undefined && row.id !== where.id) continue;
              if (where.userId !== undefined && row.userId !== where.userId) continue;
              if (where.usedAt === null && row.usedAt !== null) continue;
              if (where.expiresAt?.gt && !(row.expiresAt > where.expiresAt.gt)) {
                continue;
              }
              Object.assign(row, data);
              count += 1;
            }
            return { count };
          },
        ),
        deleteMany: vi.fn(
          async ({
            where,
          }: {
            where: { userId: string; id?: { not: string } };
          }) => {
            const before = state.tokens.length;
            state.tokens = state.tokens.filter((row) => {
              if (row.userId !== where.userId) return true;
              if (where.id?.not && row.id === where.id.not) return true;
              return false;
            });
            return { count: before - state.tokens.length };
          },
        ),
      } as unknown as ResetPasswordDbClient["passwordResetToken"],
      session: {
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
      } as unknown as ResetPasswordDbClient["session"],
      $transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
        const snapshot: FakeStore = {
          users: state.users.map((u) => ({ ...u })),
          tokens: state.tokens.map((t) => ({ ...t })),
          sessions: state.sessions.map((s) => ({ ...s })),
          nextId: state.nextId,
        };
        const txClient = makeClient(snapshot);
        const result = await callback(txClient);
        state.users = snapshot.users;
        state.tokens = snapshot.tokens;
        state.sessions = snapshot.sessions;
        state.nextId = snapshot.nextId;
        return result;
      }) as unknown as ResetPasswordDbClient["$transaction"],
    };
  }

  return { db: makeClient(store), store };
}

describe("Password reset server flows (no database)", () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    Object.assign(process.env, TEST_ENV);
    resetIpRateLimitStore();
    resetPasswordResetEmailStore();
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    vi.restoreAllMocks();
  });

  it("returns the same 200 confirmation for active, unknown, banned, and deletion-scheduled accounts, and hashes stored tokens", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    const { db, store } = createFakeDb({
      users: [
        {
          id: "user-active",
          email: "active@example.test",
          passwordHash: "old-hash",
          status: "ACTIVE",
          deletionScheduledAt: null,
          failedLogins: 0,
          lockedUntil: null,
        },
        {
          id: "user-banned",
          email: "banned@example.test",
          passwordHash: "old-hash",
          status: "BANNED",
          deletionScheduledAt: null,
          failedLogins: 0,
          lockedUntil: null,
        },
        {
          id: "user-deleted",
          email: "deleted@example.test",
          passwordHash: "old-hash",
          status: "ACTIVE",
          deletionScheduledAt: new Date("2026-12-10T00:00:00.000Z"),
          failedLogins: 0,
          lockedUntil: null,
        },
      ],
      tokens: [
        {
          id: "old-unused",
          userId: "user-active",
          tokenHash: hashResetToken("old-raw-token"),
          expiresAt: new Date("2026-12-15T10:30:00.000Z"),
          usedAt: null,
          createdAt: new Date("2026-12-15T09:30:00.000Z"),
        },
      ],
    });

    const scheduled: Array<unknown> = [];
    const sentEmails: Array<{ to: string; subject: string; text: string; html: string }> =
      [];

    for (const email of [
      "unknown@example.test",
      "banned@example.test",
      "deleted@example.test",
      "ACTIVE@EXAMPLE.TEST",
    ]) {
      const outcome = await executeForgotPassword({ email }, "203.0.113.10", {
        db,
        now,
        scheduleBackground: (task) => {
          scheduled.push(task);
        },
        sendDirectEmail: async (payload) => {
          sentEmails.push(payload);
          return { ok: true, messageId: "msg-test-1" };
        },
      });
      expect(outcome).toEqual({
        kind: "accepted",
        status: 200,
        message: authCopy.resetPassword.confirmation,
      });
    }

    expect(scheduled).toHaveLength(4);
    for (const task of scheduled) {
      if (typeof task === "function") {
        await (task as () => Promise<void> | void)();
      } else {
        await task;
      }
    }

    // Only the active user gets a reset email and a newly created token.
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0]?.to).toBe("active@example.test");
    expect(sentEmails[0]?.subject).toBe(authCopy.resetEmail.subject);
    expect(store.tokens).toHaveLength(2);

    const oldToken = store.tokens.find((t) => t.id === "old-unused");
    expect(oldToken?.usedAt).toEqual(now);

    const newToken = store.tokens.find((t) => t.id !== "old-unused")!;
    expect(newToken.userId).toBe("user-active");
    expect(newToken.expiresAt.getTime() - now.getTime()).toBe(60 * 60 * 1000);
    // Stored value is a hash, not the raw token appearing in the email link.
    const urlMatch = sentEmails[0]?.text.match(/token=([^#\s]+)/);
    expect(urlMatch?.[1]).toBeTruthy();
    expect(newToken.tokenHash).toBe(hashResetToken(urlMatch![1]!));
    expect(newToken.tokenHash).not.toBe(urlMatch![1]);
  });

  it("enforces per-email 60-second cooldown and 3-per-hour cap silently while returning the same 200 message", async () => {
    const startMs = new Date("2026-12-15T10:00:00.000Z").getTime();
    const { db } = createFakeDb({
      users: [
        {
          id: "user-1",
          email: "member@example.test",
          passwordHash: "hash",
          status: "ACTIVE",
          deletionScheduledAt: null,
          failedLogins: 0,
          lockedUntil: null,
        },
      ],
    });

    const sentEmails: string[] = [];
    const callAt = async (offsetMs: number) => {
      let pending: unknown;
      const outcome = await executeForgotPassword(
        { email: "member@example.test" },
        "203.0.113.11",
        {
          db,
          now: new Date(startMs + offsetMs),
          scheduleBackground: (fn) => {
            pending = fn;
          },
          sendDirectEmail: async (payload) => {
            sentEmails.push(payload.to);
            return { ok: true, messageId: "msg-test-2" };
          },
        },
      );
      expect(outcome.status).toBe(200);
      if (typeof pending === "function") {
        await (pending as () => Promise<void> | void)();
      } else if (pending) {
        await pending;
      }
    };

    await callAt(0); // 1st sent
    await callAt(30_000); // within 60s -> suppressed
    await callAt(61_000); // 2nd sent
    await callAt(122_000); // 3rd sent
    await callAt(183_000); // 4th within 1h -> suppressed

    expect(sentEmails).toHaveLength(3);
  });

  it("validates tokens without consuming them in check-reset-token and returns identical INVALID_TOKEN for bad states", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    const { db } = createFakeDb({
      users: [
        {
          id: "u1",
          email: "u1@example.test",
          passwordHash: "hash",
          status: "ACTIVE",
          deletionScheduledAt: null,
          failedLogins: 0,
          lockedUntil: null,
        },
      ],
      tokens: [
        {
          id: "t-valid",
          userId: "u1",
          tokenHash: hashResetToken("good-token"),
          expiresAt: new Date("2026-12-15T11:00:00.000Z"),
          usedAt: null,
          createdAt: now,
        },
        {
          id: "t-expired",
          userId: "u1",
          tokenHash: hashResetToken("expired-token"),
          expiresAt: new Date("2026-12-15T09:59:00.000Z"),
          usedAt: null,
          createdAt: now,
        },
        {
          id: "t-used",
          userId: "u1",
          tokenHash: hashResetToken("used-token"),
          expiresAt: new Date("2026-12-15T11:00:00.000Z"),
          usedAt: new Date("2026-12-15T09:55:00.000Z"),
          createdAt: now,
        },
      ],
    });

    const validResult = await executeCheckResetToken(
      { token: "good-token" },
      "203.0.113.12",
      { db, now },
    );
    expect(validResult).toEqual({ kind: "valid", status: 200 });

    for (const bad of ["unknown-token", "expired-token", "used-token"]) {
      const res = await executeCheckResetToken({ token: bad }, "203.0.113.12", {
        db,
        now,
      });
      expect(res).toEqual({
        kind: "invalid-token",
        code: "INVALID_TOKEN",
        status: 400,
        message: authCopy.errors.invalidResetToken,
      });
    }
  });

  it("sets the first password for a Google-only account, clears locks, deletes other reset tokens, revokes all sessions, sends password-changed email, and refuses token reuse", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    const { db, store } = createFakeDb({
      users: [
        {
          id: "u-reset",
          email: "reset@example.test",
          passwordHash: null,
          status: "ACTIVE",
          deletionScheduledAt: null,
          failedLogins: 5,
          lockedUntil: new Date("2026-12-15T11:00:00.000Z"),
        },
      ],
      tokens: [
        {
          id: "t-main",
          userId: "u-reset",
          tokenHash: hashResetToken("reset-secret-token"),
          expiresAt: new Date("2026-12-15T11:00:00.000Z"),
          usedAt: null,
          createdAt: now,
        },
        {
          id: "t-other",
          userId: "u-reset",
          tokenHash: hashResetToken("older-token"),
          expiresAt: new Date("2026-12-15T10:30:00.000Z"),
          usedAt: new Date("2026-12-15T09:50:00.000Z"),
          createdAt: now,
        },
      ],
      sessions: [
        {
          id: "s-1",
          userId: "u-reset",
          tokenHash: "sess-hash-1",
          revokedAt: null,
        },
        {
          id: "s-2",
          userId: "u-reset",
          tokenHash: "sess-hash-2",
          revokedAt: null,
        },
      ],
    });

    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => undefined);
    const backgroundEmails: Array<{ to: string; subject: string }> = [];

    const outcome = await executeResetPassword(
      { token: "reset-secret-token", password: "NewStrongPassword1!" },
      "203.0.113.13",
      {
        db,
        now,
        checkBreachedPassword: async () => false,
        sendBackgroundEmail: (payload) => {
          backgroundEmails.push({ to: payload.to, subject: payload.subject });
        },
      },
    );

    expect(outcome).toEqual({ kind: "success", status: 200 });
    const updatedUser = store.users[0]!;
    expect(updatedUser.passwordHash).not.toBe("old-argon2-hash");
    expect(
      await verifyPassword(updatedUser.passwordHash!, "NewStrongPassword1!"),
    ).toBe(true);
    expect(updatedUser.failedLogins).toBe(0);
    expect(updatedUser.lockedUntil).toBeNull();

    // Token marked used and other reset tokens deleted.
    expect(store.tokens).toHaveLength(1);
    expect(store.tokens[0]?.id).toBe("t-main");
    expect(store.tokens[0]?.usedAt).toEqual(now);

    // Every active session revoked.
    expect(store.sessions.every((s) => s.revokedAt?.getTime() === now.getTime())).toBe(
      true,
    );

    // Password-changed email dispatched.
    expect(backgroundEmails).toEqual([
      {
        to: "reset@example.test",
        subject: authCopy.passwordChangedEmail.subject,
      },
    ]);

    // Safe logs only.
    const logged = infoSpy.mock.calls.flat().join(" ");
    expect(logged).toContain("[auth] reset-password outcome=SUCCESS");
    expect(logged).not.toContain("reset-secret-token");
    expect(logged).not.toContain("NewStrongPassword1!");
    expect(logged).not.toContain("reset@example.test");
    expect(logged).not.toContain("u-reset");

    // Reusing the same token fails with INVALID_TOKEN.
    const reuseOutcome = await executeResetPassword(
      { token: "reset-secret-token", password: "AnotherStrongPassword1!" },
      "203.0.113.13",
      {
        db,
        now,
        checkBreachedPassword: async () => false,
      },
    );
    expect(reuseOutcome).toEqual({
      kind: "invalid-token",
      code: "INVALID_TOKEN",
      status: 400,
      message: authCopy.errors.invalidResetToken,
    });
  });

  it("refuses weak and breached passwords without consuming the token or revoking sessions", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    const { db, store } = createFakeDb({
      users: [
        {
          id: "u-2",
          email: "u2@example.test",
          passwordHash: "keep-hash",
          status: "ACTIVE",
          deletionScheduledAt: null,
          failedLogins: 0,
          lockedUntil: null,
        },
      ],
      tokens: [
        {
          id: "t-2",
          userId: "u-2",
          tokenHash: hashResetToken("valid-tok-2"),
          expiresAt: new Date("2026-12-15T11:00:00.000Z"),
          usedAt: null,
          createdAt: now,
        },
      ],
      sessions: [
        {
          id: "s-keep",
          userId: "u-2",
          tokenHash: "sess-keep",
          revokedAt: null,
        },
      ],
    });

    const weakOutcome = await executeResetPassword(
      { token: "valid-tok-2", password: "weak" },
      "203.0.113.14",
      { db, now, checkBreachedPassword: async () => false },
    );
    expect(weakOutcome.kind).toBe("validation-error");

    const breachedOutcome = await executeResetPassword(
      { token: "valid-tok-2", password: "ValidPassword1!" },
      "203.0.113.14",
      { db, now, checkBreachedPassword: async () => true },
    );
    expect(breachedOutcome).toEqual({
      kind: "breached-password",
      code: "BREACHED_PASSWORD",
      status: 400,
      message: authCopy.errors.breachedPassword,
    });

    expect(store.users[0]?.passwordHash).toBe("keep-hash");
    expect(store.tokens[0]?.usedAt).toBeNull();
    expect(store.sessions[0]?.revokedAt).toBeNull();
  });

  it("clears the session cookie with HttpOnly, Secure, SameSite=Lax, and Max-Age=0", () => {
    const cleared = buildClearedMemberSessionCookieOptions();
    expect(MEMBER_SESSION_COOKIE_NAME).toBe("clufit_member_session");
    expect(cleared.httpOnly).toBe(true);
    expect(cleared.secure).toBe(true);
    expect(cleared.sameSite).toBe("lax");
    expect(cleared.maxAge).toBe(0);
    expect(cleared.path).toBe("/");
  });
  it("reserves reset-email cooldown before a concurrent request can create another token", async () => {
    let release!: () => void;
    let started!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const entered = new Promise<void>(resolve => { started = resolve; });
    const {db, store} = createFakeDb({
      users: [{id:"user-1",email:"active@example.test",passwordHash:"old-hash",status:"ACTIVE",deletionScheduledAt:null,failedLogins:0,lockedUntil:null}],
      beforeTokenCreate: async () => { started(); await pending; },
    });
    const callbacks: Array<() => Promise<void>> = [];
    const send = vi.fn(async () => ({messageId:"test-id"}));
    const now = new Date("2026-12-15T10:00:00Z");
    for(let request=0;request<2;request++) {
      const outcome = await executeForgotPassword({email:"active@example.test"}, "203.0.113.10", {
        db, now, sendDirectEmail: send,
        scheduleBackground: task => { if(typeof task === "function") callbacks.push(async () => {await task();}); },
      });
      expect(outcome.status).toBe(200);
    }
    const first = callbacks[0]!();
    await entered;
    await callbacks[1]!();
    expect(send).not.toHaveBeenCalled();
    expect(store.tokens).toHaveLength(0);
    release(); await first;
    expect(send).toHaveBeenCalledTimes(1);
    expect(store.tokens).toHaveLength(1);
  });

});
