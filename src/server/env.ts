import "server-only";

export interface ServerEnv {
  APP_URL: string;
  ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL: boolean;
  TRUSTED_IP_HEADER: string | undefined;
  SMTP_HOST: string;
  SMTP_PORT: number;
  SMTP_SECURE: boolean;
  SMTP_USER: string;
  SMTP_PASSWORD: string;
  SMTP_FROM: string;
  OTP_PEPPER: string;
  SESSION_SECRET: string;
  ACCOUNT_DELETION_GRACE_DAYS: number;
  GOOGLE_CLIENT_ID: string | undefined;
  GOOGLE_CLIENT_SECRET: string | undefined;
}

export class EnvConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvConfigError";
  }
}

let partialGoogleConfigurationWarningLogged = false;

export type ServerEnvKey = keyof ServerEnv | "CRON_SECRET" | "DATABASE_URL";

function readRequiredString(
  source: Record<string, string | undefined>,
  name: ServerEnvKey,
  options: { trim: boolean } = { trim: true },
): string {
  const raw = source[name];
  if (raw === undefined || raw.trim().length === 0) {
    throw new EnvConfigError(`Missing required environment variable: ${name}`);
  }
  return options.trim ? raw.trim() : raw;
}

function readOptionalHeaderName(
  source: Record<string, string | undefined>,
  name: keyof ServerEnv,
): string | undefined {
  const raw = source[name];
  if (raw === undefined || raw.trim().length === 0) {
    return undefined;
  }
  const normalized = raw.trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(normalized)) {
    throw new EnvConfigError(`Invalid header name environment variable: ${name}`);
  }
  return normalized;
}

function readRequiredHttpUrl(
  source: Record<string, string | undefined>,
  name: keyof ServerEnv,
): string {
  const raw = readRequiredString(source, name);
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch (error: unknown) {
    void error;
    throw new EnvConfigError(`Invalid URL environment variable: ${name}`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new EnvConfigError(`Invalid URL protocol environment variable: ${name}`);
  }
  return raw.replace(/\/+$/, "");
}

function readStrictBoolean(
  source: Record<string, string | undefined>,
  name: keyof ServerEnv,
): boolean {
  const raw = readRequiredString(source, name).toLowerCase();
  if (raw === "true") {
    return true;
  }
  if (raw === "false") {
    return false;
  }
  // Never echo the raw environment value in error messages.
  throw new EnvConfigError(
    `Invalid boolean environment variable: ${name} (expected "true" or "false")`,
  );
}

function readPositiveInteger(
  source: Record<string, string | undefined>,
  name: keyof ServerEnv,
  max?: number,
): number {
  const raw = readRequiredString(source, name);
  if (!/^\d+$/.test(raw)) {
    throw new EnvConfigError(`Invalid numeric environment variable: ${name}`);
  }
  const parsed = Number.parseInt(raw, 10);
  if (
    !Number.isSafeInteger(parsed) ||
    parsed <= 0 ||
    (max !== undefined && parsed > max)
  ) {
    throw new EnvConfigError(`Out-of-range numeric environment variable: ${name}`);
  }
  return parsed;
}

/**
 * Validates and parses all server-only secrets, app URL, proxy header, and SMTP/lifecycle settings.
 * Error messages intentionally omit environment values to prevent secret leakage.
 */
export function parseServerEnv(
  source: Record<string, string | undefined>,
): ServerEnv {
  const googleClientIdRaw = source.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecretRaw = source.GOOGLE_CLIENT_SECRET?.trim();
  const hasGoogleId = Boolean(googleClientIdRaw);
  const hasGoogleSecret = Boolean(googleClientSecretRaw);
  const googleConfigured = hasGoogleId && hasGoogleSecret;
  if (
    hasGoogleId !== hasGoogleSecret &&
    !partialGoogleConfigurationWarningLogged
  ) {
    console.warn("[auth] google-config outcome=PARTIAL_CONFIGURATION");
    partialGoogleConfigurationWarningLogged = true;
  }

  return {
    ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL: getMemberClaimSwitch(source),
    APP_URL: readRequiredHttpUrl(source, "APP_URL"),
    TRUSTED_IP_HEADER: readOptionalHeaderName(source, "TRUSTED_IP_HEADER"),
    SMTP_HOST: readRequiredString(source, "SMTP_HOST"),
    SMTP_PORT: readPositiveInteger(source, "SMTP_PORT", 65_535),
    SMTP_SECURE: readStrictBoolean(source, "SMTP_SECURE"),
    SMTP_USER: readRequiredString(source, "SMTP_USER"),
    SMTP_PASSWORD: readRequiredString(source, "SMTP_PASSWORD", { trim: false }),
    SMTP_FROM: readRequiredString(source, "SMTP_FROM"),
    OTP_PEPPER: readRequiredString(source, "OTP_PEPPER", { trim: false }),
    SESSION_SECRET: readRequiredString(source, "SESSION_SECRET", { trim: false }),
    ACCOUNT_DELETION_GRACE_DAYS: readPositiveInteger(
      source,
      "ACCOUNT_DELETION_GRACE_DAYS",
    ),
    GOOGLE_CLIENT_ID: googleConfigured ? googleClientIdRaw : undefined,
    GOOGLE_CLIENT_SECRET: googleConfigured ? googleClientSecretRaw : undefined,
  };
}

/** Reads and validates required server environment variables from process.env. */
export function getServerEnv(): ServerEnv {
  return parseServerEnv(process.env);
}

/** Reads and validates the CRON_SECRET used to protect cron/purge endpoints. */
export function getCronSecret(
  source: Record<string, string | undefined> = process.env,
): string {
  return readRequiredString(source, "CRON_SECRET", { trim: false });
}

/** Runtime database settings are validated here without exposing connection details. */
export function getDatabaseUrl(source: Record<string, string | undefined> = process.env): string {
  const value = readRequiredString(source, "DATABASE_URL", {trim:false});
  try {
    const parsed = new URL(value);
    if (!["postgres:", "postgresql:"].includes(parsed.protocol) || !parsed.hostname || parsed.pathname.length <= 1) {
      throw new Error("Invalid connection URL");
    }
  } catch {
    throw new EnvConfigError("Invalid DATABASE_URL environment variable");
  }
  return value;
}

/** Local testing escape hatch; validate before any account lookup and on server startup. */
export function getMemberClaimSwitch(source: Record<string, string | undefined> = process.env): boolean {
  const allowed = source.ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL === undefined
    ? false : readStrictBoolean(source, "ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL");
  if (source.NODE_ENV === "production" && allowed) {
    throw new EnvConfigError("ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL must be false in production");
  }
  return allowed;
}
