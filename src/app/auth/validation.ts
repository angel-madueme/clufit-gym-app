import { authCopy } from "@/content/auth-copy";

export type AuthView = "sign-in" | "sign-up" | "verify-email" | "reset-password";

export function viewFromHash(hash: string): AuthView | undefined {
  const value = hash.slice(1);
  return value === "sign-in" || value === "sign-up" || value === "verify-email" || value === "reset-password"
    ? value
    : undefined;
}

export type AuthFieldName =
  | "fullName"
  | "email"
  | "phone"
  | "memberNumber"
  | "password"
  | "verificationCode";

export function sanitizeDigits(value: string, maximum: number): string {
  return value.replace(/\D/g, "").slice(0, maximum);
}

export function emailError(value: string): string | undefined {
  if (!value) return authCopy.errors.emailRequired;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
    ? undefined
    : authCopy.errors.emailInvalid;
}

export function fieldError(
  field: AuthFieldName,
  value: string,
  required = true
): string | undefined {
  if (!value && required) {
    if (field === "email") return authCopy.errors.emailRequired;
    if (field === "phone") return authCopy.errors.phoneRequired;
    if (field === "memberNumber") return authCopy.errors.memberNumber;
    if (field === "password") return authCopy.errors.passwordRequired;
    if (field === "verificationCode") return authCopy.errors.verificationCode;
    if (field === "fullName") return authCopy.errors.fullName;
  }

  switch (field) {
    case "fullName":
      return value.trim().length >= 2 && value.trim().split(/\s+/).length >= 2
        ? undefined
        : authCopy.errors.fullName;
    case "email":
      return emailError(value);
    case "phone": {
      const digits = value.startsWith("+") ? value.slice(1) : value;
      return /^\d{10,15}$/.test(digits)
        ? undefined
        : authCopy.errors.phoneInvalid;
    }
    case "memberNumber":
      return /^\d{6}$/.test(value) ? undefined : authCopy.errors.memberNumber;
    case "password":
      return value.length >= 8 && /[A-Za-z]/.test(value) && /\d/.test(value)
        ? undefined
        : authCopy.errors.passwordRequired;
    case "verificationCode":
      return /^\d{6}$/.test(value)
        ? undefined
        : authCopy.errors.verificationCode;
  }
}

export function isValidPhoneInput(value: string): boolean {
  return /^\+?\d*$/.test(value);
}
