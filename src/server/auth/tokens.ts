import "server-only";
import { randomBytes } from "node:crypto";
import { compareHashesConstantTime, hashWithHmacSha256 } from "@/server/auth/codes";
import { getServerEnv } from "@/server/env";

export const RANDOM_TOKEN_BYTES = 32;

/**
 * Generates a 32-byte cryptographically random URL-safe opaque token
 * for member sessions and password reset links.
 */
export function generateRandomToken(): string {
  return randomBytes(RANDOM_TOKEN_BYTES).toString("base64url");
}

/**
 * Hashes a session token with SESSION_SECRET before persisting to Session.tokenHash.
 */
export function hashSessionToken(
  token: string,
  secret: string = getServerEnv().SESSION_SECRET,
): string {
  return hashWithHmacSha256(token, secret);
}

/**
 * Verifies a candidate session token against a stored hash in constant time.
 */
export function verifySessionTokenHash(
  token: string,
  storedHash: string,
  secret: string = getServerEnv().SESSION_SECRET,
): boolean {
  return compareHashesConstantTime(hashSessionToken(token, secret), storedHash);
}
