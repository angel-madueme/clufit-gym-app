// no database
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { authCopy } from "@/content/auth-copy";
import { renderEmailLayout } from "@/server/email/layout";
import { buildTestEmail } from "@/server/email/templates/test-email";
import { buildVerificationEmail } from "@/server/email/templates/verification-email";
import { buildWelcomeEmail } from "@/server/email/templates/welcome-email";
import { buildAccountLockEmail } from "@/server/email/templates/account-lock-email";
import { buildResetEmail } from "@/server/email/templates/reset-email";
import { buildPasswordChangedEmail } from "@/server/email/templates/password-changed-email";
import { buildAccountDeletionEmail } from "@/server/email/templates/account-deletion-email";
import {
  EMAIL_THEME_COLORS,
  EMAIL_THEME_FONTS,
  EMAIL_THEME_RADII,
  emailTheme,
} from "@/server/email/theme";

const { sendMailMock, createTransportMock, afterMock } = vi.hoisted(() => ({
  sendMailMock: vi.fn(),
  createTransportMock: vi.fn(),
  afterMock: vi.fn<(callback: () => Promise<void> | void) => void>(),
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: (...args: unknown[]) => createTransportMock(...args),
  },
}));

vi.mock("next/server", () => ({
  after: (callback: () => Promise<void> | void) => afterMock(callback),
}));

import {
  createMailTransport,
  sendEmail,
  sendEmailInBackground,
  SMTP_CONNECTION_TIMEOUT_MS,
  SMTP_GREETING_TIMEOUT_MS,
  SMTP_SOCKET_TIMEOUT_MS,
} from "@/server/email/mailer";

const TEST_ENV = {
  APP_URL: "http://localhost:3000",
  SMTP_HOST: "smtp.example.test",
  SMTP_PORT: "587",
  SMTP_SECURE: "false",
  SMTP_USER: "smtp-test-user",
  SMTP_PASSWORD: "smtp-test-password-never-logged",
  SMTP_FROM: "Clufit <no-reply@example.test>",
  OTP_PEPPER: "test-pepper-never-logged",
  SESSION_SECRET: "test-session-secret-never-logged",
  ACCOUNT_DELETION_GRACE_DAYS: "30",
};

function extractRootDeclarations(css: string): Map<string, string> {
  const rootMatch = css.match(/:root\s*\{([\s\S]*?)\n\}/);
  const declarations = new Map<string, string>();
  const matches = (rootMatch?.[1] ?? "").matchAll(/(--[a-z0-9-]+)\s*:\s*([^;]+);/gi);
  for (const match of matches) {
    if (match[1] && match[2]) {
      declarations.set(match[1].trim(), match[2].trim());
    }
  }
  return declarations;
}

function resolveCssColor(name: string, declarations: Map<string, string>): string {
  let value = `var(${name})`;
  for (let depth = 0; depth < 8; depth += 1) {
    const ref = value.match(/^var\((--[a-z0-9-]+)\)$/i);
    if (!ref?.[1]) {
      break;
    }
    value = declarations.get(ref[1]) ?? value;
  }
  return value.toUpperCase();
}

function relativeLuminance(hex: string): number {
  const channels = hex
    .slice(1)
    .match(/.{2}/g)
    ?.map((pair) => {
      const value = Number.parseInt(pair, 16) / 255;
      return value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4);
    });
  if (!channels || channels.length !== 3) {
    throw new Error(`Invalid hex color: ${hex}`);
  }
  return (
    0.2126 * (channels[0] ?? 0) +
    0.7152 * (channels[1] ?? 0) +
    0.0722 * (channels[2] ?? 0)
  );
}

function contrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  return (Math.max(lumA, lumB) + 0.05) / (Math.min(lumA, lumB) + 0.05);
}

describe("Nodemailer transport, background sender, layout, and email theme", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    sendMailMock.mockReset();
    createTransportMock.mockReset();
    afterMock.mockReset();
    for (const key of Object.keys(TEST_ENV)) {
      delete process.env[key];
    }
  });

  it("Builds nodemailer transport with STARTTLS when SMTP_SECURE is false and timeouts", () => {
    Object.assign(process.env, TEST_ENV);
    createTransportMock.mockReturnValue({ sendMail: sendMailMock });

    createMailTransport();

    expect(createTransportMock).toHaveBeenCalledWith({
      host: "smtp.example.test",
      port: 587,
      secure: false,
      requireTLS: true,
      auth: {
        user: "smtp-test-user",
        pass: "smtp-test-password-never-logged",
      },
      connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
      greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
      socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
      logger: false,
      debug: false,
    });

    Object.assign(process.env, { ...TEST_ENV, SMTP_PORT: "465", SMTP_SECURE: "true" });
    createMailTransport();
    expect(createTransportMock).toHaveBeenLastCalledWith(
      expect.objectContaining({
        port: 465,
        secure: true,
        requireTLS: false,
      }),
    );
  });

  it("Sends email and logs only the fixed outcome without SMTP identifiers", async () => {
    Object.assign(process.env, TEST_ENV);
    createTransportMock.mockReturnValue({ sendMail: sendMailMock });
    sendMailMock.mockResolvedValue({ messageId: "<msg-123@example.test>" });
    const infoSpy = vi.spyOn(console, "info").mockImplementation(() => {});

    const result = await sendEmail({
      to: "member.person@example.test",
      subject: "Verify your address",
      text: "Your verification code is 123456.",
      html: "<p>Your verification code is <strong>123456</strong>.</p>",
    });

    expect(result).toEqual({ messageId: "<msg-123@example.test>" });
    expect(sendMailMock).toHaveBeenCalledWith({
      from: "Clufit <no-reply@example.test>",
      to: "member.person@example.test",
      subject: "Verify your address",
      text: "Your verification code is 123456.",
      html: "<p>Your verification code is <strong>123456</strong>.</p>",
    });

    const logged = infoSpy.mock.calls.flat().join(" ");
    expect(logged).toContain("outcome=sent");
    expect(logged).not.toContain("<msg-123@example.test>");
    expect(infoSpy).toHaveBeenCalledWith("[email] outcome=sent");
    expect(logged).not.toContain("member.person@example.test");
    expect(logged).not.toContain("123456");
    expect(logged).not.toContain("Verify your address");
    expect(logged).not.toContain("smtp-test-password-never-logged");
  });

  it("Schedules background email with Next.js after() and swallows failures safely", async () => {
    Object.assign(process.env, TEST_ENV);
    createTransportMock.mockReturnValue({ sendMail: sendMailMock });
    sendMailMock.mockRejectedValue(
      Object.assign(new Error("Auth failed for smtp-test-password-never-logged"), {
        code: "EAUTH",
      }),
    );
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    let scheduledWork: (() => Promise<void> | void) | undefined;
    afterMock.mockImplementation((callback) => {
      scheduledWork = callback;
    });

    sendEmailInBackground({
      to: "member.person@example.test",
      subject: "Secret token inside",
      text: "Reset token secret-token-value",
      html: "<p>Reset token secret-token-value</p>",
    });

    expect(afterMock).toHaveBeenCalledTimes(1);
    await expect(Promise.resolve(scheduledWork?.())).resolves.toBeUndefined();

    const errorLogged = errorSpy.mock.calls.flat().join(" ");
    expect(errorLogged).toContain("outcome=failed");
    expect(errorLogged).toContain("EAUTH");
    expect(errorLogged).not.toContain("secret-token-value");
    expect(errorLogged).not.toContain("member.person@example.test");
    expect(errorLogged).not.toContain("smtp-test-password-never-logged");
  });

  it("Escapes HTML in base layout and builds the dev test email", () => {
    const rendered = renderEmailLayout({
      heading: "Hello <Member>",
      paragraphs: ['Line & "quote"'],
      footerNote: "Footer note",
    });

    expect(rendered.html).toContain("Hello &lt;Member&gt;");
    expect(rendered.html).toContain("Line &amp; &quot;quote&quot;");
    expect(rendered.text).toContain("Hello <Member>");

    const testEmail = buildTestEmail();
    expect(testEmail.subject).toContain("Clufit");
    expect(testEmail.text).toContain("test email from Clufit");
    expect(testEmail.html).toContain("test email from Clufit");
  });

  it("Uses brand white inline text on the blue header and meets 4.5:1 contrast", () => {
    const rendered = renderEmailLayout({
      heading: "Contrast check",
      paragraphs: ["Body text"],
      footerNote: "Footer text",
    });

    expect(emailTheme.colors.brandWhite.toUpperCase()).toBe("#FFFFFF");
    expect(
      contrastRatio(emailTheme.colors.brandWhite, emailTheme.colors.brandPrimary),
    ).toBeGreaterThanOrEqual(4.5);

    const parsed = new DOMParser().parseFromString(rendered.html, "text/html");
    const cells = parsed.querySelectorAll("td");
    const headerCell = cells[0];
    const bodyCell = cells[1];
    const wordmark = headerCell?.querySelector("span");
    const heading = parsed.querySelector("h1");
    const paragraphs = parsed.querySelectorAll("p");

    expect(wordmark?.textContent).toBe("Clufit");
    expect(headerCell?.style.backgroundColor).toBe("rgb(49, 91, 234)");
    expect(headerCell?.style.color).toBe("rgb(255, 255, 255)");
    expect(wordmark?.style.color).toBe("rgb(255, 255, 255)");
    expect(wordmark?.style.backgroundColor).toBe("rgb(49, 91, 234)");
    expect(bodyCell?.style.backgroundColor).toBe("rgb(255, 255, 255)");
    expect(bodyCell?.style.color).toBe("rgb(25, 35, 63)");
    expect(heading?.style.color).toBe("rgb(25, 35, 63)");
    expect(paragraphs[0]?.style.color).toBe("rgb(25, 35, 63)");
    expect(paragraphs[1]?.style.color).toBe("rgb(64, 71, 82)");
  });

  it("Matches every copied color and font in email theme against src/styles/tokens.css", () => {
    const tokensPath = resolve(process.cwd(), "src/styles/tokens.css");
    const declarations = extractRootDeclarations(readFileSync(tokensPath, "utf8"));

    for (const [tokenName, copiedHex] of Object.entries(EMAIL_THEME_COLORS)) {
      const resolvedHex = resolveCssColor(tokenName, declarations);
      expect(copiedHex.toUpperCase(), tokenName).toBe(resolvedHex);
    }

    for (const [tokenName, copiedFont] of Object.entries(EMAIL_THEME_FONTS)) {
      const tokenValue = declarations.get(tokenName) ?? "";
      const emailFallbackStack = tokenValue.replace(/^var\(--font-[^)]+\),\s*/i, "").trim();
      expect(copiedFont, tokenName).toBe(emailFallbackStack);
    }

    for (const [tokenName, copiedRadius] of Object.entries(EMAIL_THEME_RADII)) {
      const tokenValue = declarations.get(tokenName) ?? "";
      expect(copiedRadius, tokenName).toBe(tokenValue);
    }
  });

  it("Sets matching container radius on the header top corners and bottom cell corners", () => {
    const rendered = renderEmailLayout({
      heading: "Radius check",
      paragraphs: ["Body text"],
    });

    const parsed = new DOMParser().parseFromString(rendered.html, "text/html");
    const rows = parsed.querySelectorAll("tr");
    const headerCell = rows[0]?.querySelector("td");
    const lastRowCell = rows[rows.length - 1]?.querySelector("td");

    expect(headerCell?.style.borderTopLeftRadius).toBe(emailTheme.radii.container);
    expect(headerCell?.style.borderTopRightRadius).toBe(emailTheme.radii.container);
    expect(lastRowCell?.style.borderBottomLeftRadius).toBe(emailTheme.radii.container);
    expect(lastRowCell?.style.borderBottomRightRadius).toBe(emailTheme.radii.container);
    expect(lastRowCell?.style.borderBottomLeftRadius).toBe(headerCell?.style.borderTopLeftRadius);
    expect(lastRowCell?.style.borderBottomRightRadius).toBe(headerCell?.style.borderTopRightRadius);
  });

  it("Builds the verification email with the exact copy, large 6-digit code, and no link", () => {
    const email = buildVerificationEmail("048291");

    expect(email.subject).toBe(authCopy.verificationEmail.subject);
    expect(email.text).toContain(authCopy.verificationEmail.heading);
    expect(email.text).toContain(authCopy.verificationEmail.text);
    expect(email.text).toContain("048291");
    expect(email.text).toContain(authCopy.verificationEmail.expiry);
    expect(email.text).toContain(authCopy.verificationEmail.footer);
    expect(email.text).not.toMatch(/https?:\/\//i);

    const parsed = new DOMParser().parseFromString(email.html, "text/html");
    expect(parsed.querySelectorAll("a")).toHaveLength(0);
    expect(email.html).toContain(authCopy.verificationEmail.heading);
    expect(email.html).toContain(authCopy.verificationEmail.text);
    expect(email.html).toContain("048291");
    expect(email.html).toContain(authCopy.verificationEmail.expiry);
    expect(email.html).toContain(authCopy.verificationEmail.footer);
  });

  it("Builds the welcome email with APP_URL button link and inline brand-white label", () => {
    Object.assign(process.env, TEST_ENV);
    const email = buildWelcomeEmail();

    expect(email.subject).toBe(authCopy.welcomeEmail.subject);
    expect(email.text).toContain(authCopy.welcomeEmail.heading);
    expect(email.text).toContain(authCopy.welcomeEmail.text);
    expect(email.text).toContain(`${authCopy.welcomeEmail.button}: ${TEST_ENV.APP_URL}`);
    expect(email.text).toContain(authCopy.welcomeEmail.footer);

    const parsed = new DOMParser().parseFromString(email.html, "text/html");
    const buttonLink = parsed.querySelector("a");
    expect(buttonLink).not.toBeNull();
    expect(buttonLink?.getAttribute("href")).toBe(TEST_ENV.APP_URL);
    expect(buttonLink?.textContent).toBe(authCopy.welcomeEmail.button);
    expect(buttonLink?.style.backgroundColor).toBe("rgb(49, 91, 234)");
    expect(buttonLink?.style.color).toBe("rgb(255, 255, 255)");
    expect(buttonLink?.querySelector("span")?.style.color).toBe("rgb(255, 255, 255)");
  });

  it("Builds the account lock email linking to APP_URL/auth#reset-password with exact copy", () => {
    Object.assign(process.env, TEST_ENV);
    const email = buildAccountLockEmail();
    const expectedHref = `${TEST_ENV.APP_URL}/auth#reset-password`;

    expect(email.subject).toBe(authCopy.lockEmail.subject);
    expect(email.text).toContain(authCopy.lockEmail.heading);
    expect(email.text).toContain(authCopy.lockEmail.text);
    expect(email.text).toContain(`${authCopy.lockEmail.button}: ${expectedHref}`);
    expect(email.text).toContain(authCopy.lockEmail.footer);

    const parsed = new DOMParser().parseFromString(email.html, "text/html");
    const buttonLink = parsed.querySelector("a");
    expect(buttonLink).not.toBeNull();
    expect(buttonLink?.getAttribute("href")).toBe(expectedHref);
    expect(buttonLink?.textContent).toBe(authCopy.lockEmail.button);
    expect(buttonLink?.style.backgroundColor).toBe("rgb(49, 91, 234)");
    expect(buttonLink?.style.color).toBe("rgb(255, 255, 255)");
    expect(buttonLink?.querySelector("span")?.style.color).toBe("rgb(255, 255, 255)");
  });

  it("Builds the password reset email linking to APP_URL/auth?token=...#set-password with exact copy", () => {
    Object.assign(process.env, TEST_ENV);
    const email = buildResetEmail("reset-tok-123");
    const expectedHref = `${TEST_ENV.APP_URL}/auth?token=reset-tok-123#set-password`;

    expect(email.subject).toBe(authCopy.resetEmail.subject);
    expect(email.text).toContain(authCopy.resetEmail.heading);
    expect(email.text).toContain(authCopy.resetEmail.text);
    expect(email.text).toContain(`${authCopy.resetEmail.button}: ${expectedHref}`);
    expect(email.text).toContain(authCopy.resetEmail.footer);

    const parsed = new DOMParser().parseFromString(email.html, "text/html");
    const buttonLink = parsed.querySelector("a");
    expect(buttonLink).not.toBeNull();
    expect(buttonLink?.getAttribute("href")).toBe(expectedHref);
    expect(buttonLink?.textContent).toBe(authCopy.resetEmail.button);
    expect(buttonLink?.style.backgroundColor).toBe("rgb(49, 91, 234)");
    expect(buttonLink?.style.color).toBe("rgb(255, 255, 255)");
  });

  it("Builds the password changed email linking to APP_URL/auth#reset-password with exact copy", () => {
    Object.assign(process.env, TEST_ENV);
    const email = buildPasswordChangedEmail();
    const expectedHref = `${TEST_ENV.APP_URL}/auth#reset-password`;

    expect(email.subject).toBe(authCopy.passwordChangedEmail.subject);
    expect(email.text).toContain(authCopy.passwordChangedEmail.heading);
    expect(email.text).toContain(authCopy.passwordChangedEmail.text);
    expect(email.text).toContain(
      `${authCopy.passwordChangedEmail.button}: ${expectedHref}`,
    );
    expect(email.text).toContain(authCopy.passwordChangedEmail.footer);

    const parsed = new DOMParser().parseFromString(email.html, "text/html");
    const buttonLink = parsed.querySelector("a");
    expect(buttonLink).not.toBeNull();
    expect(buttonLink?.getAttribute("href")).toBe(expectedHref);
    expect(buttonLink?.textContent).toBe(authCopy.passwordChangedEmail.button);
    expect(buttonLink?.style.backgroundColor).toBe("rgb(49, 91, 234)");
    expect(buttonLink?.style.color).toBe("rgb(255, 255, 255)");
  });

  it("Builds the account deletion scheduled email with dynamic grace days and no button", () => {
    const email = buildAccountDeletionEmail(30);

    expect(email.subject).toBe(authCopy.deletionScheduledEmail.subject);
    expect(email.text).toContain(authCopy.deletionScheduledEmail.heading);
    expect(email.text).toContain(
      authCopy.deletionScheduledEmail.formatText(30),
    );
    expect(email.text).toContain(authCopy.deletionScheduledEmail.footer);

    const customEmail = buildAccountDeletionEmail(14);
    expect(customEmail.text).toContain("14 days");
    expect(customEmail.html).toContain("14 days");

    const parsed = new DOMParser().parseFromString(email.html, "text/html");
    expect(parsed.querySelectorAll("a")).toHaveLength(0);
  });
});
