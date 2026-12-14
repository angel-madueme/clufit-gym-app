// no database
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderEmailLayout } from "@/server/email/layout";
import { buildTestEmail } from "@/server/email/templates/test-email";
import { EMAIL_THEME_COLORS, EMAIL_THEME_FONTS } from "@/server/email/theme";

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

  it("Sends email and logs only outcome and messageId without sensitive content", async () => {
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
    expect(logged).toContain("<msg-123@example.test>");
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
  });
});
