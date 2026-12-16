// no database
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/server/db/client", () => ({ prisma: {} }));

import {
  createMemberSession,
  MEMBER_SESSION_COOKIE_NAME,
  MEMBER_SESSION_MAX_AGE_SECONDS,
  type SessionStoreClient,
} from "@/server/auth/session";
import { hashSessionToken } from "@/server/auth/tokens";

const VALID_TEST_ENV = {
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

describe("Member session creation helper", () => {
  afterEach(() => {
    for (const key of Object.keys(VALID_TEST_ENV)) {
      delete process.env[key];
    }
  });

  it("Stores only the hashed session token and always sets HttpOnly, Secure, SameSite=Lax cookie options", async () => {
    Object.assign(process.env, VALID_TEST_ENV);

    const now = new Date("2026-12-15T00:00:00.000Z");
    const expectedExpiry = new Date(
      now.getTime() + MEMBER_SESSION_MAX_AGE_SECONDS * 1000,
    );

    const createMock = vi.fn().mockResolvedValue({
      id: "session-1",
      expiresAt: expectedExpiry,
    });
    const fakeDb: SessionStoreClient = {
      session: {
        create: createMock,
      } as unknown as SessionStoreClient["session"],
    };

    const created = await createMemberSession("user-1", { db: fakeDb, now });

    expect(created.sessionId).toBe("session-1");
    expect(created.cookie.name).toBe(MEMBER_SESSION_COOKIE_NAME);
    expect(created.cookie.value).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(created.cookie.options).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: "/",
      maxAge: MEMBER_SESSION_MAX_AGE_SECONDS,
      expires: expectedExpiry,
    });

    const createArgs = createMock.mock.calls[0]?.[0] as {
      data: { userId: string; tokenHash: string; expiresAt: Date };
    };
    expect(createArgs.data.userId).toBe("user-1");
    expect(createArgs.data.tokenHash).toBe(hashSessionToken(created.cookie.value));
    expect(createArgs.data.tokenHash).not.toBe(created.cookie.value);
    expect(createArgs.data.expiresAt).toEqual(expectedExpiry);
  });
});
