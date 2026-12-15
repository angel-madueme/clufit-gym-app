// no database
import { describe, expect, it } from "vitest";
import {
  authActionSchema,
  evaluatePasswordRules,
  normalizeEmail,
  normalizeNigerianPhoneToE164,
  normalizePasswordEnds,
  normalizeSpaces,
  signUpInputSchema,
} from "@/validation/auth";

const BASE_VALID_SIGNUP = {
  fullName: "Test Member",
  email: "test@example.com",
  phone: "08000000001",
  memberNumber: "100001",
};

describe("Shared Zod sign-up validation and normalization", () => {
  it("Trims, collapses repeated spaces, lowercases email, and preserves name casing", () => {
    expect(normalizeSpaces("  Ada   Okafor  ")).toBe("Ada Okafor");
    expect(normalizeEmail("  ADA.Okafor@Example.COM  ")).toBe("ada.okafor@example.com");
    expect(normalizePasswordEnds("  Pass  1234!  ")).toBe("Pass  1234!");

    const parsed = signUpInputSchema.parse({
      fullName: "  ada   mcDonald  ",
      email: "  ADA.MCDONALD@EXAMPLE.COM  ",
      phone: "08000000001",
      memberNumber: "100001",
      password: "  Strong  Pass1!  ",
    });

    expect(parsed.fullName).toBe("ada mcDonald");
    expect(parsed.email).toBe("ada.mcdonald@example.com");
    expect(parsed.phone).toBe("+2348000000001");
    expect(parsed.memberNumber).toBe("100001");
    expect(parsed.password).toBe("Strong  Pass1!");
  });

  it("Converts supported Nigerian phone formats to canonical E.164 and rejects others", () => {
    expect(normalizeNigerianPhoneToE164("08000000001")).toBe("+2348000000001");
    expect(normalizeNigerianPhoneToE164("2348000000001")).toBe("+2348000000001");
    expect(normalizeNigerianPhoneToE164("+2348000000001")).toBe("+2348000000001");
    expect(normalizeNigerianPhoneToE164("0800 000 0001")).toBe("+2348000000001");

    expect(normalizeNigerianPhoneToE164("+14155552671")).toBeNull();
    expect(normalizeNigerianPhoneToE164("0800000001")).toBeNull();
    expect(normalizeNigerianPhoneToE164("+2340800000001")).toBeNull();
    expect(normalizeNigerianPhoneToE164("not-a-phone")).toBeNull();
  });

  it("Enforces 6-digit member numbers and every stricter FR-8a password rule", () => {
    expect(
      signUpInputSchema.safeParse({
        ...BASE_VALID_SIGNUP,
        memberNumber: "12345",
        password: "Password1!",
      }).success,
    ).toBe(false);

    // Rejects old letter+number rule when uppercase or symbol is missing.
    expect(
      signUpInputSchema.safeParse({
        ...BASE_VALID_SIGNUP,
        password: "strongpass8",
      }).success,
    ).toBe(false);
    expect(
      signUpInputSchema.safeParse({
        ...BASE_VALID_SIGNUP,
        password: "Password1",
      }).success,
    ).toBe(false);

    // Missing individual rules: length, uppercase, lowercase, number, symbol (spaces do not count as symbols).
    expect(evaluatePasswordRules("   Pa1!abc   ").minLength).toBe(false);
    expect(evaluatePasswordRules("password1!").uppercase).toBe(false);
    expect(evaluatePasswordRules("PASSWORD1!").lowercase).toBe(false);
    expect(evaluatePasswordRules("Password!").number).toBe(false);
    expect(evaluatePasswordRules("Pass word1").symbol).toBe(false);
    expect(evaluatePasswordRules("Password1é").symbol).toBe(false);

    // Accepts 8 chars, internal space with symbol, and 128 chars; rejects 129 chars.
    expect(
      signUpInputSchema.safeParse({
        ...BASE_VALID_SIGNUP,
        password: "Pass1!ab",
      }).success,
    ).toBe(true);
    expect(
      signUpInputSchema.safeParse({
        ...BASE_VALID_SIGNUP,
        password: "Pass word1!",
      }).success,
    ).toBe(true);
    expect(
      signUpInputSchema.safeParse({
        ...BASE_VALID_SIGNUP,
        password: `Aa1!${"x".repeat(124)}`,
      }).success,
    ).toBe(true);
    expect(
      signUpInputSchema.safeParse({
        ...BASE_VALID_SIGNUP,
        password: `Aa1!${"x".repeat(125)}`,
      }).success,
    ).toBe(false);
  });

  it("Keeps sign-in lenient for weak stored passwords while applying the strict rule on reset-password", () => {
    expect(
      authActionSchema.safeParse({
        action: "sign-in",
        email: "member@example.com",
        password: "  weak  ",
      }),
    ).toEqual({
      success: true,
      data: {
        action: "sign-in",
        email: "member@example.com",
        password: "weak",
      },
    });

    expect(
      authActionSchema.safeParse({
        action: "reset-password",
        token: "token-value",
        password: "strongpass8",
      }).success,
    ).toBe(false);
  });
});
