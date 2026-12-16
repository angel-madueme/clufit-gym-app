// no database
import { afterEach, describe, expect, it } from "vitest";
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
    for (const key of Object.keys(VALID_TEST_ENV)) {
      delete process.env[key];
    }
    delete process.env.TRUSTED_IP_HEADER;
  });

  it("Parses valid SMTP, auth secret, app URL, optional IP header, and grace-day values with exact types", () => {
    const parsed = parseServerEnv({ ...VALID_TEST_ENV });

    expect(parsed).toEqual({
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

  it("Validates CRON_SECRET in getCronSecret without leaking values", () => {
    expect(getCronSecret({ CRON_SECRET: "cron-test-secret" })).toBe(
      "cron-test-secret",
    );
    expect(() => getCronSecret({})).toThrowError(EnvConfigError);
    expect(() => getCronSecret({ CRON_SECRET: "   " })).toThrowError(
      /CRON_SECRET/,
    );
  });
});
