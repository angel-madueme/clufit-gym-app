import "server-only";
import { cookies } from "next/headers";
import type { PrismaClient } from "@/generated/prisma/client";
import { MEMBER_SESSION_COOKIE_NAME } from "@/server/auth/session";
import { hashSessionToken } from "@/server/auth/tokens";
import { prisma } from "@/server/db/client";

export interface CurrentUser {
  userId: string;
  memberId: string;
  email: string;
  emailVerified: boolean;
}

export interface VerifiedMemberUser extends CurrentUser {
  emailVerified: true;
}

export class UnauthenticatedError extends Error {
  constructor(message = "Authentication required.") {
    super(message);
    this.name = "UnauthenticatedError";
  }
}

export class UnverifiedMemberError extends Error {
  constructor(message = "Email verification required.") {
    super(message);
    this.name = "UnverifiedMemberError";
  }
}

export interface CookieReader {
  get(name: string): { value: string } | undefined;
}

export type SessionLookupDbClient = Pick<PrismaClient, "session">;

/**
 * Validates the member session cookie, token hash, expiry, revocation,
 * and account eligibility (not locked, banned, or scheduled for deletion).
 */
export async function getCurrentUser(
  options: {
    cookieStore?: CookieReader;
    db?: SessionLookupDbClient;
    now?: Date;
  } = {},
): Promise<CurrentUser | null> {
  const cookieStore = options.cookieStore ?? (await cookies());
  const rawToken = cookieStore.get(MEMBER_SESSION_COOKIE_NAME)?.value?.trim();
  if (!rawToken) {
    return null;
  }

  const db = options.db ?? prisma;
  const now = options.now ?? new Date();
  const tokenHash = hashSessionToken(rawToken);

  const session = await db.session.findUnique({
    where: { tokenHash },
    select: {
      expiresAt: true,
      revokedAt: true,
      user: {
        select: {
          id: true,
          memberId: true,
          email: true,
          emailVerifiedAt: true,
          status: true,
          lockedUntil: true,
          deletionScheduledAt: true,
        },
      },
    },
  });

  if (!session || session.revokedAt !== null || session.expiresAt <= now) {
    return null;
  }

  const { user } = session;
  if (
    !user ||
    user.status !== "ACTIVE" ||
    (user.lockedUntil !== null && user.lockedUntil > now) ||
    user.deletionScheduledAt !== null
  ) {
    return null;
  }

  return {
    userId: user.id,
    memberId: user.memberId,
    email: user.email,
    emailVerified: user.emailVerifiedAt !== null,
  };
}

/**
 * Enforces both an authenticated session and a verified email before any member data access.
 */
export async function requireVerifiedMember(
  options: {
    cookieStore?: CookieReader;
    db?: SessionLookupDbClient;
    now?: Date;
  } = {},
): Promise<VerifiedMemberUser> {
  const currentUser = await getCurrentUser(options);
  if (!currentUser) {
    throw new UnauthenticatedError();
  }
  if (!currentUser.emailVerified) {
    throw new UnverifiedMemberError();
  }
  return currentUser as VerifiedMemberUser;
}
