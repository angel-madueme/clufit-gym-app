// no database
import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { proxy } from "@/proxy";

vi.mock("@/server/db/client", () => ({ prisma: {} }));

import {
  getCurrentUser,
  requireVerifiedMember,
  UnauthenticatedError,
  UnverifiedMemberError,
  type SessionLookupDbClient,
} from "@/server/auth/get-current-user";
import { MEMBER_SESSION_COOKIE_NAME } from "@/server/auth/session";
import { hashSessionToken } from "@/server/auth/tokens";

const TEST_ENV = {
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

function makeCookieStore(value?: string) {
  return {
    get: (name: string) =>
      name === MEMBER_SESSION_COOKIE_NAME && value !== undefined
        ? { value }
        : undefined,
  };
}

describe("getCurrentUser, requireVerifiedMember, and cookie-presence proxy", () => {
  beforeEach(() => {
    Object.assign(process.env, TEST_ENV);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    for (const key of Object.keys(TEST_ENV)) {
      delete process.env[key];
    }
  });

  it("Returns user identity only for valid, unrevoked, unexpired, active, unlocked, non-deleted sessions", async () => {
    const now = new Date("2026-12-15T12:00:00.000Z");
    const rawToken = "opaque-session-token-value";
    const expectedHash = hashSessionToken(rawToken);

    const findUnique = vi.fn().mockResolvedValue({
      expiresAt: new Date("2027-01-14T12:00:00.000Z"),
      revokedAt: null,
      user: {
        id: "user-1",
        memberId: "member-1",
        email: "member@example.com",
        emailVerifiedAt: null,
        status: "ACTIVE",
        lockedUntil: null,
        deletionScheduledAt: null,
      },
    });
    const fakeDb: SessionLookupDbClient = {
      session: { findUnique } as unknown as SessionLookupDbClient["session"],
    };

    const unverified = await getCurrentUser({
      cookieStore: makeCookieStore(rawToken),
      db: fakeDb,
      now,
    });
    expect(findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { tokenHash: expectedHash } }),
    );
    expect(unverified).toEqual({
      userId: "user-1",
      memberId: "member-1",
      email: "member@example.com",
      emailVerified: false,
    });

    // Missing cookie -> null
    await expect(
      getCurrentUser({ cookieStore: makeCookieStore(undefined), db: fakeDb, now }),
    ).resolves.toBeNull();

    // Missing DB session -> null
    findUnique.mockResolvedValueOnce(null);
    await expect(
      getCurrentUser({ cookieStore: makeCookieStore(rawToken), db: fakeDb, now }),
    ).resolves.toBeNull();

    // Revoked session -> null
    findUnique.mockResolvedValueOnce({
      expiresAt: new Date("2027-01-14T12:00:00.000Z"),
      revokedAt: new Date("2026-12-15T11:00:00.000Z"),
      user: {
        id: "user-1",
        memberId: "member-1",
        email: "member@example.com",
        emailVerifiedAt: now,
        status: "ACTIVE",
        lockedUntil: null,
        deletionScheduledAt: null,
      },
    });
    await expect(
      getCurrentUser({ cookieStore: makeCookieStore(rawToken), db: fakeDb, now }),
    ).resolves.toBeNull();

    // Expired session -> null
    findUnique.mockResolvedValueOnce({
      expiresAt: new Date("2026-12-15T11:59:59.000Z"),
      revokedAt: null,
      user: {
        id: "user-1",
        memberId: "member-1",
        email: "member@example.com",
        emailVerifiedAt: now,
        status: "ACTIVE",
        lockedUntil: null,
        deletionScheduledAt: null,
      },
    });
    await expect(
      getCurrentUser({ cookieStore: makeCookieStore(rawToken), db: fakeDb, now }),
    ).resolves.toBeNull();

    // Locked account -> null
    findUnique.mockResolvedValueOnce({
      expiresAt: new Date("2027-01-14T12:00:00.000Z"),
      revokedAt: null,
      user: {
        id: "user-1",
        memberId: "member-1",
        email: "member@example.com",
        emailVerifiedAt: now,
        status: "ACTIVE",
        lockedUntil: new Date("2026-12-15T13:00:00.000Z"),
        deletionScheduledAt: null,
      },
    });
    await expect(
      getCurrentUser({ cookieStore: makeCookieStore(rawToken), db: fakeDb, now }),
    ).resolves.toBeNull();

    // Banned account -> null
    findUnique.mockResolvedValueOnce({
      expiresAt: new Date("2027-01-14T12:00:00.000Z"),
      revokedAt: null,
      user: {
        id: "user-1",
        memberId: "member-1",
        email: "member@example.com",
        emailVerifiedAt: now,
        status: "BANNED",
        lockedUntil: null,
        deletionScheduledAt: null,
      },
    });
    await expect(
      getCurrentUser({ cookieStore: makeCookieStore(rawToken), db: fakeDb, now }),
    ).resolves.toBeNull();

    // Deletion scheduled -> null
    findUnique.mockResolvedValueOnce({
      expiresAt: new Date("2027-01-14T12:00:00.000Z"),
      revokedAt: null,
      user: {
        id: "user-1",
        memberId: "member-1",
        email: "member@example.com",
        emailVerifiedAt: now,
        status: "ACTIVE",
        lockedUntil: null,
        deletionScheduledAt: new Date("2026-12-15T10:00:00.000Z"),
      },
    });
    await expect(
      getCurrentUser({ cookieStore: makeCookieStore(rawToken), db: fakeDb, now }),
    ).resolves.toBeNull();
  });

  it("Refuses unauthenticated and unverified users in requireVerifiedMember", async () => {
    const now = new Date("2026-12-15T12:00:00.000Z");
    const findUnique = vi.fn().mockResolvedValue(null);
    const fakeDb: SessionLookupDbClient = {
      session: { findUnique } as unknown as SessionLookupDbClient["session"],
    };

    await expect(
      requireVerifiedMember({ cookieStore: makeCookieStore(undefined), db: fakeDb, now }),
    ).rejects.toBeInstanceOf(UnauthenticatedError);

    findUnique.mockResolvedValueOnce({
      expiresAt: new Date("2027-01-14T12:00:00.000Z"),
      revokedAt: null,
      user: {
        id: "user-1",
        memberId: "member-1",
        email: "member@example.com",
        emailVerifiedAt: null,
        status: "ACTIVE",
        lockedUntil: null,
        deletionScheduledAt: null,
      },
    });
    await expect(
      requireVerifiedMember({ cookieStore: makeCookieStore("raw-token"), db: fakeDb, now }),
    ).rejects.toBeInstanceOf(UnverifiedMemberError);

    findUnique.mockResolvedValueOnce({
      expiresAt: new Date("2027-01-14T12:00:00.000Z"),
      revokedAt: null,
      user: {
        id: "user-1",
        memberId: "member-1",
        email: "member@example.com",
        emailVerifiedAt: now,
        status: "ACTIVE",
        lockedUntil: null,
        deletionScheduledAt: null,
      },
    });
    await expect(
      requireVerifiedMember({ cookieStore: makeCookieStore("raw-token"), db: fakeDb, now }),
    ).resolves.toEqual({
      userId: "user-1",
      memberId: "member-1",
      email: "member@example.com",
      emailVerified: true,
    });
  });

  it("Redirects /home without member cookie to /auth#sign-in and allows requests carrying the cookie", () => {
    const missingCookieReq = new NextRequest("http://localhost:3000/home");
    const redirectRes = proxy(missingCookieReq);
    expect(redirectRes.status).toBe(307);
    expect(redirectRes.headers.get("location")).toBe(
      "http://localhost:3000/auth#sign-in",
    );

    // Separate staff/owner cookies never bypass the member /home guard.
    const staffOnlyReq = new NextRequest("http://localhost:3000/home", {
      headers: { cookie: "clufit_staff_session=abc" },
    });
    const staffRedirect = proxy(staffOnlyReq);
    expect(staffRedirect.status).toBe(307);

    const withMemberCookieReq = new NextRequest("http://localhost:3000/home", {
      headers: { cookie: `${MEMBER_SESSION_COOKIE_NAME}=any-opaque-token` },
    });
    const passRes = proxy(withMemberCookieReq);
    expect(passRes.status).toBe(200);
  });
});
