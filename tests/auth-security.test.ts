// no database
import { describe, expect, it, vi } from "vitest";
import {
  compareHashesConstantTime,
  generateVerificationCode,
  hashResetToken,
  hashVerificationCode,
} from "@/server/auth/codes";
import {
  ARGON2ID_MEMORY_COST_KIB,
  ARGON2ID_PARALLELISM,
  ARGON2ID_TIME_COST,
  hashPassword,
  verifyPassword,
} from "@/server/auth/passwords";
import {
  generateRandomToken,
  hashSessionToken,
  verifySessionTokenHash,
} from "@/server/auth/tokens";

const { randomIntSpy } = vi.hoisted(() => ({
  randomIntSpy: vi.fn<(...args: unknown[]) => number>(),
}));

vi.mock("node:crypto", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:crypto")>();
  return {
    ...actual,
    randomInt: (...args: Parameters<typeof actual.randomInt>) => {
      if (randomIntSpy.getMockImplementation()) {
        return randomIntSpy(...args);
      }
      return actual.randomInt(...args);
    },
  };
});

describe("Auth verification code, token, HMAC, and Argon2id helpers", () => {
  it("Generates six-digit numeric verification codes and keeps leading zeros", () => {
    randomIntSpy.mockReturnValueOnce(42);
    expect(generateVerificationCode()).toBe("000042");

    randomIntSpy.mockReturnValueOnce(0);
    expect(generateVerificationCode()).toBe("000000");

    randomIntSpy.mockReset();

    for (let index = 0; index < 30; index += 1) {
      const code = generateVerificationCode();
      expect(code).toMatch(/^\d{6}$/);
      expect(code).toHaveLength(6);
    }
  });

  it("Hashes codes and reset tokens deterministically with a pepper and compares in constant time", () => {
    const pepperA = "test-pepper-alpha";
    const pepperB = "test-pepper-beta";
    const code = "048291";
    const resetToken = generateRandomToken();

    const codeHash1 = hashVerificationCode(code, pepperA);
    const codeHash2 = hashVerificationCode(code, pepperA);
    const codeHashOtherPepper = hashVerificationCode(code, pepperB);

    expect(codeHash1).toBe(codeHash2);
    expect(codeHash1).not.toBe(codeHashOtherPepper);
    expect(codeHash1).not.toBe(code);

    const resetHash1 = hashResetToken(resetToken, pepperA);
    const resetHash2 = hashResetToken(resetToken, pepperA);
    const resetHashOtherPepper = hashResetToken(resetToken, pepperB);

    expect(resetHash1).toBe(resetHash2);
    expect(resetHash1).not.toBe(resetHashOtherPepper);
    expect(resetHash1).not.toBe(resetToken);

    expect(compareHashesConstantTime(codeHash1, codeHash2)).toBe(true);
    expect(compareHashesConstantTime(codeHash1, codeHashOtherPepper)).toBe(false);
    expect(compareHashesConstantTime(codeHash1, `${codeHash1}00`)).toBe(false);
    expect(compareHashesConstantTime("", "")).toBe(false);
  });

  it("Generates distinct 32-byte base64url tokens and hashes session tokens", () => {
    const tokenA = generateRandomToken();
    const tokenB = generateRandomToken();

    expect(tokenA).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenB).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(tokenA).not.toBe(tokenB);

    const sessionSecret = "test-session-secret";
    const storedHash = hashSessionToken(tokenA, sessionSecret);
    expect(storedHash).not.toBe(tokenA);
    expect(verifySessionTokenHash(tokenA, storedHash, sessionSecret)).toBe(true);
    expect(verifySessionTokenHash(tokenB, storedHash, sessionSecret)).toBe(false);
  });

  it("Hashes and verifies passwords with OWASP Argon2id parameters and salted digests", async () => {
    expect(ARGON2ID_MEMORY_COST_KIB).toBe(19_456);
    expect(ARGON2ID_TIME_COST).toBe(2);
    expect(ARGON2ID_PARALLELISM).toBe(1);

    const firstHash = await hashPassword("  TrainHard2026!  ");
    const secondHash = await hashPassword("TrainHard2026!");

    expect(firstHash).toContain("$argon2id$");
    expect(firstHash).toContain("m=19456,t=2,p=1");
    expect(firstHash).not.toBe(secondHash);

    await expect(verifyPassword(firstHash, "TrainHard2026!")).resolves.toBe(true);
    await expect(verifyPassword(firstHash, "  TrainHard2026!  ")).resolves.toBe(true);
    await expect(verifyPassword(firstHash, "WrongPass123")).resolves.toBe(false);
    await expect(verifyPassword(firstHash, "   ")).resolves.toBe(false);
  });
});
