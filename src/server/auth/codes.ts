import "server-only";
import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { getServerEnv } from "@/server/env";

export const VERIFICATION_CODE_LENGTH = 6;
const VERIFICATION_CODE_UPPER_BOUND = 1_000_000;

/**
 * Generates a cryptographically random six-digit verification code,
 * preserving leading zeros (FR-2).
 */
export function generateVerificationCode(): string {
  return randomInt(0, VERIFICATION_CODE_UPPER_BOUND)
    .toString()
    .padStart(VERIFICATION_CODE_LENGTH, "0");
}

/** Computes an HMAC-SHA256 hex digest using the supplied secret/pepper. */
export function hashWithHmacSha256(value: string, key: string): string {
  if (!key) {
    throw new Error("HMAC key must not be empty.");
  }
  return createHmac("sha256", key).update(value, "utf8").digest("hex");
}

/** Hashes a six-digit verification code with OTP_PEPPER before database storage. */
export function hashVerificationCode(
  code: string,
  pepper: string = getServerEnv().OTP_PEPPER,
): string {
  return hashWithHmacSha256(code, pepper);
}

/** Hashes a password reset token with OTP_PEPPER before database storage. */
export function hashResetToken(
  token: string,
  pepper: string = getServerEnv().OTP_PEPPER,
): string {
  return hashWithHmacSha256(token, pepper);
}

/**
 * Verifies a candidate six-digit code against a stored HMAC-SHA256 hash
 * using the exact same hashVerificationCode helper and constant-time comparison.
 */
export function verifyVerificationCodeHash(
  code: string,
  storedHash: string,
  pepper: string = getServerEnv().OTP_PEPPER,
): boolean {
  return compareHashesConstantTime(
    hashVerificationCode(code, pepper),
    storedHash,
  );
}

/**
 * Compares two encoded hash digests in constant time to avoid timing leaks.
 */
export function compareHashesConstantTime(hashA: string, hashB: string): boolean {
  if (hashA.length === 0 || hashB.length === 0) {
    return false;
  }
  const bufferA = Buffer.from(hashA, "utf8");
  const bufferB = Buffer.from(hashB, "utf8");
  if (bufferA.length !== bufferB.length) {
    return false;
  }
  return timingSafeEqual(bufferA, bufferB);
}
