// no database
import { afterEach, vi, describe, expect, it } from "vitest";
import { EnvConfigError, getCronSecret, getServerEnv, parseServerEnv } from "@/server/env";

const VALID_TEST_ENV = {
  APP_URL: "http://localhost:3000",
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_SECURE: "false",
  SMTP_USER: "smtp-test-user",
  SMTP_PASSWORD: "test-only-smtp-password",
  SMTP_FROM: "Clufit <no-reply@example.test>",
  OTP_PEPPER: "test-only-otp-pepper",
  SESSION_SECRET: "test-only-session-secret",
  ACCOUNT_DELETION_GRACE_DAYS: "30",
} as const;

describe("Server environment config validation", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    for (const key of Object.keys(VALID_TEST_ENV)) {
      delete process.env[key];
    }
    delete process.env.TRUSTED_IP_HEADER;
  });

  it("Parses valid SMTP, auth secret, app URL, optional IP header, and grace-day values with exact types", () => {
    const parsed = parseServerEnv({ ...VALID_TEST_ENV });

    expect(parsed).toEqual({
      ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL:false,
      APP_URL: "http://localhost:3000",
      TRUSTED_IP_HEADER: undefined,
      SMTP_HOST: "smtp.example.test",
      SMTP_PORT: 587,
      SMTP_SECURE: false,
      SMTP_USER: "smtp-test-user",
      SMTP_PASSWORD: "test-only-smtp-password",
      SMTP_FROM: "Clufit <no-reply@example.test>",
      OTP_PEPPER: "test-only-otp-pepper",
      SESSION_SECRET: "test-only-session-secret",
      ACCOUNT_DELETION_GRACE_DAYS: 30,
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: undefined,
    });

    const withHeader = parseServerEnv({
      ...VALID_TEST_ENV,
      APP_URL: "https://clufit.example.test/",
      TRUSTED_IP_HEADER: "X-Forwarded-For",
      SMTP_PORT: "465",
      SMTP_SECURE: "true",
    });
    expect(withHeader.APP_URL).toBe("https://clufit.example.test");
    expect(withHeader.TRUSTED_IP_HEADER).toBe("x-forwarded-for");
    expect(withHeader.SMTP_SECURE).toBe(true);
    expect(withHeader.SMTP_PORT).toBe(465);
  });

  it("Rejects invalid APP_URL and TRUSTED_IP_HEADER without printing values", () => {
    let badUrlMessage = "";
    try {
      parseServerEnv({ ...VALID_TEST_ENV, APP_URL: "ftp://secret-host.test" });
    } catch (error: unknown) {
      badUrlMessage = (error as Error).message;
    }
    expect(badUrlMessage).toContain("APP_URL");
    expect(badUrlMessage).not.toContain("secret-host.test");

    let badHeaderMessage = "";
    try {
      parseServerEnv({ ...VALID_TEST_ENV, TRUSTED_IP_HEADER: "bad header!" });
    } catch (error: unknown) {
      badHeaderMessage = (error as Error).message;
    }
    expect(badHeaderMessage).toContain("TRUSTED_IP_HEADER");
    expect(badHeaderMessage).not.toContain("bad header!");
  });

  it.each(Object.keys(VALID_TEST_ENV))(
    "Throws naming %s when missing or blank without leaking other env values",
    (missingKey) => {
      const candidate: Record<string, string | undefined> = { ...VALID_TEST_ENV };
      delete candidate[missingKey];

      let thrown: unknown;
      try {
        parseServerEnv(candidate);
      } catch (error: unknown) {
        thrown = error;
      }

      expect(thrown).toBeInstanceOf(EnvConfigError);
      const message = (thrown as Error).message;
      expect(message).toContain(missingKey);
      for (const value of Object.values(VALID_TEST_ENV)) {
        if (value.length > 4) {
          expect(message).not.toContain(value);
        }
      }
    },
  );

  it("Rejects invalid boolean and numeric values by variable name without printing values", () => {
    expect(() =>
      parseServerEnv({ ...VALID_TEST_ENV, SMTP_SECURE: "yes-secret-flag" }),
    ).toThrowError(new RegExp("SMTP_SECURE"));

    let badSecureMessage = "";
    try {
      parseServerEnv({ ...VALID_TEST_ENV, SMTP_SECURE: "yes-secret-flag" });
    } catch (error: unknown) {
      badSecureMessage = (error as Error).message;
    }
    expect(badSecureMessage).toContain("SMTP_SECURE");
    expect(badSecureMessage).not.toContain("yes-secret-flag");

    let badPortMessage = "";
    try {
      parseServerEnv({ ...VALID_TEST_ENV, SMTP_PORT: "99999" });
    } catch (error: unknown) {
      badPortMessage = (error as Error).message;
    }
    expect(badPortMessage).toContain("SMTP_PORT");
    expect(badPortMessage).not.toContain("99999");

    let badGraceMessage = "";
    try {
      parseServerEnv({
        ...VALID_TEST_ENV,
        ACCOUNT_DELETION_GRACE_DAYS: "thirty-days",
      });
    } catch (error: unknown) {
      badGraceMessage = (error as Error).message;
    }
    expect(badGraceMessage).toContain("ACCOUNT_DELETION_GRACE_DAYS");
    expect(badGraceMessage).not.toContain("thirty-days");
  });

  it("Reads directly from process.env in getServerEnv", () => {
    Object.assign(process.env, VALID_TEST_ENV);
    const loaded = getServerEnv();
    expect(loaded.ACCOUNT_DELETION_GRACE_DAYS).toBe(30);
    expect(loaded.SMTP_PORT).toBe(587);
  });

  it.each([
    ["GOOGLE_CLIENT_ID", "test-client-id"],
    ["GOOGLE_CLIENT_SECRET", "test-client-secret"],
  ])("treats a half-configured Google pair as disabled without startup failure", (key, value) => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const parsed = parseServerEnv({ ...VALID_TEST_ENV, [key]: value });
    expect(parsed.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(parsed.GOOGLE_CLIENT_SECRET).toBeUndefined();
    expect(warn.mock.calls.join(" ")).not.toContain(value);
  });

  it("logs one fixed warning for a partial Google pair", async () => {
    vi.resetModules();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { parseServerEnv: parseFresh } = await import("@/server/env");
    parseFresh({ ...VALID_TEST_ENV, GOOGLE_CLIENT_ID: "test-id" });
    parseFresh({ ...VALID_TEST_ENV, GOOGLE_CLIENT_SECRET: "test-secret" });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith("[auth] google-config outcome=PARTIAL_CONFIGURATION");
    expect(warn.mock.calls.join(" ")).not.toContain("test-id");
    expect(warn.mock.calls.join(" ")).not.toContain("test-secret");
  });

  it("accepts Google credentials only as a complete pair", () => {
    const parsed = parseServerEnv({ ...VALID_TEST_ENV, GOOGLE_CLIENT_ID: "test-id", GOOGLE_CLIENT_SECRET: "test-secret" });
    expect(parsed.GOOGLE_CLIENT_ID).toBe("test-id");
    expect(parsed.GOOGLE_CLIENT_SECRET).toBe("test-secret");
  });

  it("Validates CRON_SECRET in getCronSecret without leaking values", () => {
    expect(getCronSecret({ CRON_SECRET: "cron-test-secret" })).toBe(
      "cron-test-secret",
    );
    expect(() => getCronSecret({})).toThrowError(EnvConfigError);
    expect(() => getCronSecret({ CRON_SECRET: "   " })).toThrowError(
      /CRON_SECRET/,
    );
  });
  it("defaults the member claim switch to false and accepts explicit boolean strings", () => {
    expect(parseServerEnv({...VALID_TEST_ENV}).ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL).toBe(false);
    expect(parseServerEnv({...VALID_TEST_ENV,ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL:"true",NODE_ENV:"development"}).ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL).toBe(true);
    expect(parseServerEnv({...VALID_TEST_ENV,ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL:"false",NODE_ENV:"production"}).ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL).toBe(false);
    expect(()=>parseServerEnv({...VALID_TEST_ENV,ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL:"yes"})).toThrow(/ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL/);
  });
  it("refuses production configuration and startup when member claims without email are enabled", async () => {
    expect(()=>parseServerEnv({...VALID_TEST_ENV,ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL:"true",NODE_ENV:"production"})).toThrow(/ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL/);
    vi.stubEnv("NODE_ENV","production");
    vi.stubEnv("ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL","true");
    const {register}=await import("@/instrumentation");
    await expect(register()).rejects.toThrow(/ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL/);
    vi.stubEnv("ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL","false");
    await expect(register()).resolves.toBeUndefined();
  });

});
