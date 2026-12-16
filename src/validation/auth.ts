import { z } from "zod";
import { authCopy } from "@/content/auth-copy";

export type AuthFieldName =
  | "fullName"
  | "email"
  | "phone"
  | "memberNumber"
  | "password"
  | "verificationCode";

/** Trims surrounding whitespace and collapses repeated internal whitespace without changing casing. */
export function normalizeSpaces(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

/** Trims surrounding whitespace, collapses spaces, and lowercases email addresses. */
export function normalizeEmail(value: string): string {
  return normalizeSpaces(value).toLowerCase();
}

/**
 * Trims only leading and trailing spaces per FR-8a while keeping all internal
 * characters, spacing, and casing intact.
 */
export function normalizePasswordEnds(value: string): string {
  return value.trim();
}

/**
 * Converts Nigerian phone numbers (`080...`, `234...`, `+234...`) to canonical
 * E.164 (`+234...`). Returns null if the value is not a supported Nigerian number.
 */
export function normalizeNigerianPhoneToE164(value: string): string | null {
  const compact = value.trim().replace(/[\s-]+/g, "");
  if (/^\+234[1-9]\d{9}$/.test(compact)) {
    return compact;
  }
  if (/^234[1-9]\d{9}$/.test(compact)) {
    return `+${compact}`;
  }
  if (/^0[1-9]\d{9}$/.test(compact)) {
    return `+234${compact.slice(1)}`;
  }
  return null;
}

export const fullNameSchema = z.string().transform((value, ctx) => {
  const normalized = normalizeSpaces(value);
  const words = normalized.length > 0 ? normalized.split(" ") : [];
  if (normalized.length < 2 || words.length < 2) {
    ctx.addIssue({ code: "custom", message: authCopy.errors.fullName });
    return z.NEVER;
  }
  return normalized;
});

export const emailSchema = z.string().transform((value, ctx) => {
  const normalized = normalizeEmail(value);
  if (normalized.length === 0) {
    ctx.addIssue({ code: "custom", message: authCopy.errors.emailRequired });
    return z.NEVER;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    ctx.addIssue({ code: "custom", message: authCopy.errors.emailInvalid });
    return z.NEVER;
  }
  return normalized;
});

export const nigerianPhoneSchema = z.string().transform((value, ctx) => {
  const trimmed = value.trim();
  if (trimmed.length === 0) {
    ctx.addIssue({ code: "custom", message: authCopy.errors.phoneRequired });
    return z.NEVER;
  }
  const e164 = normalizeNigerianPhoneToE164(trimmed);
  if (!e164) {
    ctx.addIssue({ code: "custom", message: authCopy.errors.phoneInvalid });
    return z.NEVER;
  }
  return e164;
});

export const memberNumberSchema = z.string().transform((value, ctx) => {
  const trimmed = value.trim();
  if (!/^\d{6}$/.test(trimmed)) {
    ctx.addIssue({ code: "custom", message: authCopy.errors.memberNumber });
    return z.NEVER;
  }
  return trimmed;
});

export interface PasswordChecklistState {
  minLength: boolean;
  uppercase: boolean;
  lowercase: boolean;
  number: boolean;
  symbol: boolean;
  withinMaxLength: boolean;
  allValid: boolean;
}

/**
 * Evaluates the FR-8a password rules on outer-trimmed password text.
 * A symbol is any character that is not a letter, a digit, or whitespace.
 */
export function evaluatePasswordRules(password: string): PasswordChecklistState {
  const trimmed = normalizePasswordEnds(password);
  const minLength = trimmed.length >= 8;
  const withinMaxLength = trimmed.length <= 128;
  const uppercase = /\p{Lu}/u.test(trimmed);
  const lowercase = /\p{Ll}/u.test(trimmed);
  const number = /[0-9]/.test(trimmed);
  const symbol = /[^\p{L}0-9\s]/u.test(trimmed);

  return {
    minLength,
    uppercase,
    lowercase,
    number,
    symbol,
    withinMaxLength,
    allValid:
      minLength &&
      withinMaxLength &&
      uppercase &&
      lowercase &&
      number &&
      symbol,
  };
}

export const signUpPasswordSchema = z.string().transform((value, ctx) => {
  const trimmed = normalizePasswordEnds(value);
  if (!evaluatePasswordRules(trimmed).allValid) {
    ctx.addIssue({ code: "custom", message: authCopy.errors.passwordRequired });
    return z.NEVER;
  }
  return trimmed;
});

export const signInPasswordSchema = z.string().transform((value, ctx) => {
  const trimmed = normalizePasswordEnds(value);
  if (trimmed.length === 0) {
    ctx.addIssue({ code: "custom", message: authCopy.errors.passwordRequired });
    return z.NEVER;
  }
  return trimmed;
});

export const verificationCodeSchema = z.string().transform((value, ctx) => {
  const trimmed = value.trim();
  if (!/^\d{6}$/.test(trimmed)) {
    ctx.addIssue({ code: "custom", message: authCopy.errors.verificationCode });
    return z.NEVER;
  }
  return trimmed;
});

export const signUpInputSchema = z.object({
  fullName: fullNameSchema,
  email: emailSchema,
  phone: nigerianPhoneSchema,
  memberNumber: memberNumberSchema,
  password: signUpPasswordSchema,
});

export type SignUpInput = z.infer<typeof signUpInputSchema>;

export const signInInputSchema = z.object({
  email: emailSchema,
  password: signInPasswordSchema,
});

export const deleteAccountInputSchema = z.object({
  password: signInPasswordSchema,
});

export type SignInInput = z.infer<typeof signInInputSchema>;

export const forgotPasswordInputSchema = z.object({
  email: emailSchema,
});

export type ForgotPasswordInput = z.infer<typeof forgotPasswordInputSchema>;

export const checkResetTokenInputSchema = z.object({
  token: z.string().trim().min(1),
});

export type CheckResetTokenInput = z.infer<typeof checkResetTokenInputSchema>;

export const resetPasswordInputSchema = z.object({
  token: z.string().trim().min(1),
  password: signUpPasswordSchema,
});

export type ResetPasswordInput = z.infer<typeof resetPasswordInputSchema>;

export const authActionSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("sign-up"),
    fullName: fullNameSchema,
    email: emailSchema,
    phone: nigerianPhoneSchema,
    memberNumber: memberNumberSchema,
    password: signUpPasswordSchema,
  }),
  z.object({
    action: z.literal("sign-in"),
    email: emailSchema,
    password: signInPasswordSchema,
  }),
  z.object({
    action: z.literal("verify-email"),
    verificationCode: verificationCodeSchema,
  }),
  z.object({
    action: z.literal("resend-code"),
  }),
  z.object({
    action: z.literal("forgot-password"),
    email: emailSchema,
  }),
  z.object({
    action: z.literal("reset-password"),
    token: z.string().min(1),
    password: signUpPasswordSchema,
  }),
  z.object({
    action: z.literal("delete-account"),
    password: signInPasswordSchema,
  }),
]);

export function validateFieldWithSchema(
  schema: z.ZodType<string>,
  value: string,
): string | undefined {
  const parsed = schema.safeParse(value);
  if (parsed.success) {
    return undefined;
  }
  return parsed.error.issues[0]?.message;
}
