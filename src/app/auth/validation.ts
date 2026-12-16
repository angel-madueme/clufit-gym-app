import {
  emailSchema,
  evaluatePasswordRules,
  fullNameSchema,
  memberNumberSchema,
  nigerianPhoneSchema,
  signInPasswordSchema,
  signUpPasswordSchema,
  validateFieldWithSchema,
  verificationCodeSchema,
  type AuthFieldName,
} from "@/validation/auth";

export {
  evaluatePasswordRules,
  type AuthFieldName,
};

export type AuthView = "sign-in" | "sign-up" | "reset-password" | "set-password";

export function viewFromHash(hash: string): AuthView | undefined {
  const value = hash.slice(1);
  return value === "sign-in" ||
    value === "sign-up" ||
    value === "reset-password" ||
    value === "set-password"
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
