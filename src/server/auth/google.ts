import "server-only";
import { createHash, createHmac, randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@/generated/prisma/client";
import { compareHashesConstantTime } from "@/server/auth/codes";
import {
  createMemberSession,
  type CreatedMemberSession,
} from "@/server/auth/session";
import { isUniqueConstraintError } from "@/server/auth/sign-up";
import { prisma } from "@/server/db/client";
import { getServerEnv } from "@/server/env";
import {
  MAX_FULL_NAME_LENGTH,
  normalizeEmail,
  normalizeSpaces,
} from "@/validation/auth";

export const GOOGLE_OAUTH_COOKIE_NAME = "clufit_google_oauth";
export const GOOGLE_OAUTH_TTL_SECONDS = 10 * 60;

export const GOOGLE_PENDING_COOKIE_NAME = "clufit_google_pending";
export const GOOGLE_PENDING_TTL_SECONDS = 15 * 60;

export const GOOGLE_AUTHORIZATION_ENDPOINT =
  "https://accounts.google.com/o/oauth2/v2/auth";
export const GOOGLE_TOKEN_ENDPOINT = "https://oauth2.googleapis.com/token";
export const GOOGLE_TOKEN_TIMEOUT_MS = 5000;

export interface GoogleOAuthCookiePayload {
  state: string;
  nonce: string;
  codeVerifier: string;
  exp: number;
}

export interface GooglePendingCookiePayload {
  sub: string;
  email: string;
  name: string;
  exp: number;
}

export interface GoogleTokenClaims {
  sub: string;
  email: string;
  name: string;
}

export type GoogleCallbackDbClient = Pick<
  PrismaClient,
  "oAuthIdentity" | "user" | "session" | "$transaction"
>;

export type GoogleCallbackOutcome =
  | {
      kind: "signed-in";
      session: CreatedMemberSession;
    }
  | {
      kind: "needs-completion";
      pendingCookieValue: string;
      pendingCookieMaxAgeSeconds: number;
      pendingCookieExpires: Date;
    }
  | {
      kind: "failed";
      reason:
        | "GOOGLE_NOT_CONFIGURED"
        | "INVALID_STATE_COOKIE"
        | "PROVIDER_ERROR_OR_MISSING_PARAMS"
        | "STATE_MISMATCH"
        | "TOKEN_EXCHANGE_FAILED"
        | "INVALID_ID_TOKEN"
        | "ACCOUNT_BLOCKED"
        | "ACCOUNT_UNVERIFIED_OR_BLOCKED"
        | "UNIQUE_CONFLICT";
    };

export function buildGoogleCookieOptions(maxAgeSeconds: number, expires: Date) {
  return {
    httpOnly: true as const,
    secure: true as const,
    sameSite: "lax" as const,
    path: "/" as const,
    maxAge: maxAgeSeconds,
    expires,
  };
}

export function buildClearedGoogleCookieOptions() {
  return {
    httpOnly: true as const,
    secure: true as const,
    sameSite: "lax" as const,
    path: "/" as const,
    maxAge: 0,
    expires: new Date(0),
  };
}

function signPayload(encodedPayload: string, secret: string): string {
  return createHmac("sha256", secret)
    .update(encodedPayload)
    .digest("base64url");
}

export function sealSignedCookiePayload<T extends { exp: number }>(
  payload: T,
  secret: string,
): string {
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  const signature = signPayload(encoded, secret);
  return `${encoded}.${signature}`;
}

export function openSignedCookiePayload<T extends { exp: number }>(
  rawCookie: string | undefined,
  secret: string,
  nowMs: number,
  validate: (value: unknown) => value is T,
): T | null {
  if (!rawCookie) {
    return null;
  }
  const dotIndex = rawCookie.indexOf(".");
  if (dotIndex <= 0 || dotIndex === rawCookie.length - 1) {
    return null;
  }
  const encoded = rawCookie.slice(0, dotIndex);
  const providedSig = rawCookie.slice(dotIndex + 1);
  if (!encoded || !providedSig || providedSig.includes(".")) {
    return null;
  }
  const expectedSig = signPayload(encoded, secret);
  if (!compareHashesConstantTime(providedSig, expectedSig)) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    );
    if (!validate(parsed)) {
      return null;
    }
    if (!Number.isFinite(parsed.exp) || parsed.exp <= nowMs) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function isGoogleOAuthCookiePayload(
  value: unknown,
): value is GoogleOAuthCookiePayload {
  if (value === null || typeof value !== "object") {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.state === "string" &&
    record.state.length > 0 &&
    typeof record.nonce === "string" &&
    record.nonce.length > 0 &&
    typeof record.codeVerifier === "string" &&
    record.codeVerifier.length > 0 &&
    typeof record.exp === "number"
  );
}

export function isGooglePendingCookiePayload(
  value: unknown,
): value is GooglePendingCookiePayload {
  if (value === null || typeof value !== "object") {
    return false;
  }
  const record = value as Record<string, unknown>;
  return (
    typeof record.sub === "string" &&
    record.sub.length > 0 &&
    typeof record.email === "string" &&
    record.email.length > 0 &&
    typeof record.name === "string" &&
    typeof record.exp === "number"
  );
}

export function buildGoogleRedirectUri(appUrl: string): string {
  return `${appUrl.replace(/\/+$/, "")}/api/auth/google/callback`;
}

export function createPkceCodeChallenge(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier).digest("base64url");
}

export function generateGoogleOAuthStartParams(
  clientId: string,
  appUrl: string,
  secret: string,
  now: Date = new Date(),
): {
  authorizationUrl: string;
  cookieValue: string;
  cookieExpires: Date;
} {
  const state = randomBytes(32).toString("base64url");
  const nonce = randomBytes(32).toString("base64url");
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createPkceCodeChallenge(codeVerifier);
  const cookieExpires = new Date(
    now.getTime() + GOOGLE_OAUTH_TTL_SECONDS * 1000,
  );

  const cookieValue = sealSignedCookiePayload<GoogleOAuthCookiePayload>(
    {
      state,
      nonce,
      codeVerifier,
      exp: cookieExpires.getTime(),
    },
    secret,
  );

  const url = new URL(GOOGLE_AUTHORIZATION_ENDPOINT);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", buildGoogleRedirectUri(appUrl));
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("code_challenge", codeChallenge);
  url.searchParams.set("code_challenge_method", "S256");
  url.searchParams.set("prompt", "select_account");

  return {
    authorizationUrl: url.toString(),
    cookieValue,
    cookieExpires,
  };
}

export function resolveGoogleDisplayName(
  nameClaim: unknown,
  givenNameClaim: unknown,
  normalizedEmail: string,
): string {
  const raw =
    typeof nameClaim === "string" && normalizeSpaces(nameClaim).length > 0
      ? normalizeSpaces(nameClaim)
      : typeof givenNameClaim === "string" &&
          normalizeSpaces(givenNameClaim).length > 0
        ? normalizeSpaces(givenNameClaim)
        : normalizeSpaces(normalizedEmail.split("@")[0] ?? "");
  return raw.slice(0, MAX_FULL_NAME_LENGTH);
}

export function verifyGoogleIdTokenClaims(
  idToken: string,
  expected: {
    clientId: string;
    nonce: string;
    nowMs: number;
  },
): GoogleTokenClaims | null {
  // The ID token is received directly from Google's token endpoint over TLS,
  // so skipping JWS signature verification is permitted by OpenID Connect Core 3.1.3.7.
  const parts = idToken.split(".");
  if (parts.length !== 3 || !parts[1]) {
    return null;
  }

  let claims: Record<string, unknown>;
  try {
    const decoded = Buffer.from(parts[1], "base64url").toString("utf8");
    const parsed: unknown = JSON.parse(decoded);
    if (parsed === null || typeof parsed !== "object") {
      return null;
    }
    claims = parsed as Record<string, unknown>;
  } catch {
    return null;
  }

  if (
    claims.iss !== "accounts.google.com" &&
    claims.iss !== "https://accounts.google.com"
  ) {
    return null;
  }
  if (claims.aud !== expected.clientId) {
    return null;
  }
  if (
    typeof claims.exp !== "number" ||
    !Number.isFinite(claims.exp) ||
    claims.exp * 1000 <= expected.nowMs
  ) {
    return null;
  }
  if (
    typeof claims.nonce !== "string" ||
    !compareHashesConstantTime(claims.nonce, expected.nonce)
  ) {
    return null;
  }
  if (typeof claims.sub !== "string" || claims.sub.trim().length === 0) {
    return null;
  }
  if (typeof claims.email !== "string" || claims.email.trim().length === 0) {
    return null;
  }
  if (claims.email_verified !== true) {
    return null;
  }

  const email = normalizeEmail(claims.email);
  if (!email.includes("@")) {
    return null;
  }

  return {
    sub: claims.sub,
    email,
    name: resolveGoogleDisplayName(claims.name, claims.given_name, email),
  };
}

export async function exchangeGoogleAuthorizationCode(
  params: {
    code: string;
    codeVerifier: string;
    clientId: string;
    clientSecret: string;
    redirectUri: string;
  },
  fetchFn: typeof fetch = fetch,
): Promise<string | null> {
  const body = new URLSearchParams({
    client_id: params.clientId,
    client_secret: params.clientSecret,
    code: params.code,
    code_verifier: params.codeVerifier,
    grant_type: "authorization_code",
    redirect_uri: params.redirectUri,
  });

  let response: Response;
  try {
    response = await fetchFn(GOOGLE_TOKEN_ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: body.toString(),
      signal: AbortSignal.timeout(GOOGLE_TOKEN_TIMEOUT_MS),
    });
  } catch {
    return null;
  }

  if (!response.ok) {
    return null;
  }

  const payload = (await response.json().catch(() => null)) as
    | { id_token?: unknown }
    | null;
  if (!payload || typeof payload.id_token !== "string" || !payload.id_token) {
    return null;
  }
  return payload.id_token;
}

export interface GoogleCallbackDependencies {
  db?: GoogleCallbackDbClient;
  fetchFn?: typeof fetch;
  now?: Date;
  env?: ReturnType<typeof getServerEnv>;
}

export async function executeGoogleCallback(
  params: {
    code: string | null;
    state: string | null;
    error: string | null;
    oauthCookieRaw: string | undefined;
  },
  deps: GoogleCallbackDependencies = {},
): Promise<GoogleCallbackOutcome> {
  const env = deps.env ?? getServerEnv();
  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) {
    return { kind: "failed", reason: "GOOGLE_NOT_CONFIGURED" };
  }

  const now = deps.now ?? new Date();
  const db = deps.db ?? prisma;
  const fetchFn = deps.fetchFn ?? fetch;

  const oauthCookie = openSignedCookiePayload(
    params.oauthCookieRaw,
    env.SESSION_SECRET,
    now.getTime(),
    isGoogleOAuthCookiePayload,
  );
  if (!oauthCookie) {
    return { kind: "failed", reason: "INVALID_STATE_COOKIE" };
  }

  if (params.error || !params.code || !params.state) {
    return { kind: "failed", reason: "PROVIDER_ERROR_OR_MISSING_PARAMS" };
  }

  if (!compareHashesConstantTime(params.state, oauthCookie.state)) {
    return { kind: "failed", reason: "STATE_MISMATCH" };
  }

  const idToken = await exchangeGoogleAuthorizationCode(
    {
      code: params.code,
      codeVerifier: oauthCookie.codeVerifier,
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      redirectUri: buildGoogleRedirectUri(env.APP_URL),
    },
    fetchFn,
  );
  if (!idToken) {
    return { kind: "failed", reason: "TOKEN_EXCHANGE_FAILED" };
  }

  const claims = verifyGoogleIdTokenClaims(idToken, {
    clientId: env.GOOGLE_CLIENT_ID,
    nonce: oauthCookie.nonce,
    nowMs: now.getTime(),
  });
  if (!claims) {
    return { kind: "failed", reason: "INVALID_ID_TOKEN" };
  }

  try {
    const existingIdentity = await db.oAuthIdentity.findUnique({
      where: {
        provider_subject: { provider: "GOOGLE", subject: claims.sub },
      },
      select: {
        user: {
          select: {
            id: true,
            status: true,
            deletionScheduledAt: true,
            lockedUntil: true,
          },
        },
      },
    });

    if (existingIdentity) {
      if (
        existingIdentity.user.status === "BANNED" ||
        existingIdentity.user.deletionScheduledAt !== null ||
        (existingIdentity.user.lockedUntil !== null && existingIdentity.user.lockedUntil > now)
      ) {
        return { kind: "failed", reason: "ACCOUNT_BLOCKED" };
      }
      const session = await createMemberSession(existingIdentity.user.id, {
        db,
        now,
      });
      return { kind: "signed-in", session };
    }

    const existingUser = await db.user.findUnique({
      where: { email: claims.email },
      select: {
        id: true,
        emailVerifiedAt: true,
        status: true,
        deletionScheduledAt: true,
        lockedUntil: true,
      },
    });

    if (existingUser) {
      if (
        existingUser.emailVerifiedAt === null ||
        existingUser.status === "BANNED" ||
        existingUser.deletionScheduledAt !== null ||
        (existingUser.lockedUntil !== null && existingUser.lockedUntil > now)
      ) {
        return { kind: "failed", reason: "ACCOUNT_UNVERIFIED_OR_BLOCKED" };
      }

      const session = await db.$transaction(
        async (tx: Prisma.TransactionClient) => {
          await tx.oAuthIdentity.create({
            data: {
              userId: existingUser.id,
              provider: "GOOGLE",
              subject: claims.sub,
            },
          });
          return createMemberSession(existingUser.id, { db: tx, now });
        },
      );
      return { kind: "signed-in", session };
    }
  } catch (error: unknown) {
    if (isUniqueConstraintError(error)) {
      return { kind: "failed", reason: "UNIQUE_CONFLICT" };
    }
    throw error;
  }

  const pendingExpires = new Date(
    now.getTime() + GOOGLE_PENDING_TTL_SECONDS * 1000,
  );
  const pendingCookieValue = sealSignedCookiePayload<GooglePendingCookiePayload>(
    {
      sub: claims.sub,
      email: claims.email,
      name: claims.name,
      exp: pendingExpires.getTime(),
    },
    env.SESSION_SECRET,
  );

  return {
    kind: "needs-completion",
    pendingCookieValue,
    pendingCookieMaxAgeSeconds: GOOGLE_PENDING_TTL_SECONDS,
    pendingCookieExpires: pendingExpires,
  };
}
