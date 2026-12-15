// no database
import { describe, expect, it } from "vitest";
import {
  normalizeEmail,
  normalizeNigerianPhoneToE164,
  normalizePasswordEnds,
  normalizeSpaces,
  signUpInputSchema,
} from "@/validation/auth";

describe("Shared Zod sign-up validation and normalization", () => {
  it("Trims, collapses repeated spaces, lowercases email, and preserves name casing", () => {
    expect(normalizeSpaces("  Ada   Okafor  ")).toBe("Ada Okafor");
    expect(normalizeEmail("  ADA.Okafor@Example.COM  ")).toBe("ada.okafor@example.com");
    expect(normalizePasswordEnds("  Pass  1234  ")).toBe("Pass  1234");

    const parsed = signUpInputSchema.parse({
      fullName: "  ada   mcDonald  ",
      email: "  ADA.MCDONALD@EXAMPLE.COM  ",
      phone: "08000000001",
      memberNumber: "100001",
      password: "  Strong  Pass1  ",
    });

    expect(parsed.fullName).toBe("ada mcDonald");
    expect(parsed.email).toBe("ada.mcdonald@example.com");
    expect(parsed.phone).toBe("+2348000000001");
    expect(parsed.memberNumber).toBe("100001");
    expect(parsed.password).toBe("Strong  Pass1");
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

  it("Enforces 6-digit member numbers and trimmed 8-128 char password strength", () => {
    expect(
      signUpInputSchema.safeParse({
        fullName: "Test Member",
        email: "test@example.com",
        phone: "08000000001",
        memberNumber: "12345",
        password: "Password1",
      }).success,
    ).toBe(false);

    expect(
      signUpInputSchema.safeParse({
        fullName: "Test Member",
        email: "test@example.com",
        phone: "08000000001",
        memberNumber: "100001",
        password: "   abc1234   ",
      }).success,
    ).toBe(false);

    expect(
      signUpInputSchema.safeParse({
        fullName: "Test Member",
        email: "test@example.com",
        phone: "08000000001",
        memberNumber: "100001",
        password: `a1${"x".repeat(127)}`,
      }).success,
    ).toBe(false);
  });
});
