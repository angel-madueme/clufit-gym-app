import { authCopy } from "@/content/auth-copy";
import {
  emailSchema,
  evaluatePasswordRules,
  fullNameSchema,
  memberNumberSchema,
  nigerianPhoneSchema,
  normalizeEmail,
  normalizeNigerianPhoneToE164,
  normalizePasswordEnds,
  normalizeSpaces,
  signInPasswordSchema,
  signUpInputSchema,
  signUpPasswordSchema,
  validateFieldWithSchema,
  verificationCodeSchema,
  type AuthFieldName,
  type PasswordChecklistState,
  type SignUpInput,
} from "@/validation/auth";

export {
  evaluatePasswordRules,
  normalizeEmail,
  normalizeNigerianPhoneToE164,
  normalizePasswordEnds,
  normalizeSpaces,
  signUpInputSchema,
  type AuthFieldName,
  type PasswordChecklistState,
  type SignUpInput,
};

export type AuthView = "sign-in" | "sign-up" | "verify-email" | "reset-password";

export function viewFromHash(hash: string): AuthView | undefined {
  const value = hash.slice(1);
  return value === "sign-in" ||
    value === "sign-up" ||
    value === "verify-email" ||
    value === "reset-password"
    ? value
    : undefined;
}

export function sanitizeDigits(value: string, maximum: number): string {
  return value.replace(/\D/g, "").slice(0, maximum);
}

export function emailError(value: string): string | undefined {
  return validateFieldWithSchema(emailSchema, value);
}

export function fieldError(
  field: AuthFieldName,
  value: string,
  required = true,
  options: { signUpPassword?: boolean } = {},
): string | undefined {
  if (!value && !required) {
    return undefined;
  }

  switch (field) {
    case "fullName":
      return validateFieldWithSchema(fullNameSchema, value);
    case "email":
      return validateFieldWithSchema(emailSchema, value);
    case "phone":
      return validateFieldWithSchema(nigerianPhoneSchema, value);
    case "memberNumber":
      return validateFieldWithSchema(memberNumberSchema, value);
    case "password":
      // Default to sign-up password rules when called without signIn mode, preserving existing caller expectations.
      return validateFieldWithSchema(
        options.signUpPassword === false
          ? signInPasswordSchema
          : signUpPasswordSchema,
        value,
      );
    case "verificationCode":
      return validateFieldWithSchema(verificationCodeSchema, value);
  }
}

export function isValidPhoneInput(value: string): boolean {
  return /^\+?[\d\s-]*$/.test(value);
}

export { authCopy };
