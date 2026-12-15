import "server-only";
import argon2 from "argon2";
import { randomBytes } from "node:crypto";
import { normalizePasswordEnds } from "@/validation/auth";

// OWASP Password Storage Cheat Sheet minimum configuration for Argon2id (m=19 MiB, t=2, p=1).
export const ARGON2ID_MEMORY_COST_KIB = 19_456;
export const ARGON2ID_TIME_COST = 2;
export const ARGON2ID_PARALLELISM = 1;

export const ARGON2ID_HASH_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: ARGON2ID_MEMORY_COST_KIB,
  timeCost: ARGON2ID_TIME_COST,
  parallelism: ARGON2ID_PARALLELISM,
} as const;

export const normalizePasswordInput = normalizePasswordEnds;

let dummyHashPromise: Promise<string> | undefined;

async function getDummyPasswordHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2.hash(
      randomBytes(32).toString("hex"),
      ARGON2ID_HASH_OPTIONS,
    );
  }
  return dummyHashPromise;
}

/** Hashes a password with Argon2id using OWASP recommended parameters. */
export async function hashPassword(password: string): Promise<string> {
  const normalized = normalizePasswordInput(password);
  if (normalized.length === 0) {
    throw new Error("Password must not be empty.");
  }
  return argon2.hash(normalized, ARGON2ID_HASH_OPTIONS);
}

/** Verifies a password against an encoded Argon2id hash. */
export async function verifyPassword(
  passwordHash: string,
  candidatePassword: string,
): Promise<boolean> {
  const normalized = normalizePasswordInput(candidatePassword);
  if (normalized.length === 0 || !passwordHash.startsWith("$argon2id$")) {
    return false;
  }
  return argon2.verify(passwordHash, normalized);
}

/**
 * Runs a real Argon2id verification against an ephemeral hash when sign-in rejects
 * a missing, passwordless, banned, or deletion-scheduled account so response timing
 * matches a normal credential check. Always resolves to false.
 */
export async function verifyDummyPassword(
  candidatePassword: string,
): Promise<false> {
  const dummyHash = await getDummyPasswordHash();
  await verifyPassword(dummyHash, candidatePassword);
  return false;
}
