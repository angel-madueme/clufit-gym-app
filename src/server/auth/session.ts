import "server-only";
import { cookies } from "next/headers";
import type { PrismaClient } from "@/generated/prisma/client";
import { generateRandomToken, hashSessionToken } from "@/server/auth/tokens";
import { prisma } from "@/server/db/client";

export const MEMBER_SESSION_COOKIE_NAME = "clufit_member_session";
export const MEMBER_SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export interface ClearedMemberSessionCookieOptions {
  httpOnly: true;
  secure: true;
  sameSite: "lax";
  path: "/";
  maxAge: 0;
  expires: Date;
}

export interface CookieReader {
  get(name: string): { value: string } | undefined;
}

/**
 * Builds cookie attributes that clear the member session cookie across browsers.
 */
export function buildClearedMemberSessionCookieOptions(): ClearedMemberSessionCookieOptions {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    expires: new Date(0),
  };
}

/**
 * Revokes only the current device's member session by setting revokedAt,
 * leaving any other device sessions intact. Safe and idempotent to call twice.
 */
export async function revokeCurrentMemberSession(
  options: {
    cookieStore?: CookieReader;
    db?: SessionStoreClient;
    now?: Date;
  } = {},
): Promise<void> {
  const cookieStore = options.cookieStore ?? (await cookies());
  const rawToken = cookieStore.get(MEMBER_SESSION_COOKIE_NAME)?.value?.trim();
  if (!rawToken) {
    return;
  }

  const db = options.db ?? prisma;
  const now = options.now ?? new Date();
  const tokenHash = hashSessionToken(rawToken);

  await db.session.updateMany({
    where: {
      tokenHash,
      revokedAt: null,
    },
    data: {
      revokedAt: now,
    },
  });
}

export interface MemberSessionCookie {
  name: string;
  value: string;
  options: {
    httpOnly: true;
    secure: true;
    sameSite: "lax";
    path: "/";
    maxAge: number;
    expires: Date;
  };
}

export interface CreatedMemberSession {
  sessionId: string;
  expiresAt: Date;
  cookie: MemberSessionCookie;
}

export type SessionStoreClient = Pick<PrismaClient, "session">;

/**
 * Builds HttpOnly, Secure, SameSite=Lax cookie attributes per FR-4 and security rules.
 */
export function buildMemberSessionCookieOptions(
  expiresAt: Date,
): MemberSessionCookie["options"] {
  return {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: MEMBER_SESSION_MAX_AGE_SECONDS,
    expires: expiresAt,
  };
}

/**
 * Creates a fresh 30-day member session storing only its hashed token in PostgreSQL.
 * Returns the opaque token inside cookie attributes so sign-up and sign-in share one helper.
 */
export async function createMemberSession(
  userId: string,
  options: {
    db?: SessionStoreClient;
    now?: Date;
  } = {},
): Promise<CreatedMemberSession> {
  const db = options.db ?? prisma;
  const now = options.now ?? new Date();
  const rawToken = generateRandomToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(
    now.getTime() + MEMBER_SESSION_MAX_AGE_SECONDS * 1000,
  );

  const created = await db.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
    },
    select: {
      id: true,
      expiresAt: true,
    },
  });

  return {
    sessionId: created.id,
    expiresAt: created.expiresAt,
    cookie: {
      name: MEMBER_SESSION_COOKIE_NAME,
      value: rawToken,
      options: buildMemberSessionCookieOptions(created.expiresAt),
    },
  };
}
