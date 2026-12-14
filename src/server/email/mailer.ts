import "server-only";
import { after } from "next/server";
import nodemailer, { type Transporter } from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { EnvConfigError, getServerEnv, type ServerEnv } from "@/server/env";

export const SMTP_CONNECTION_TIMEOUT_MS = 10_000;
export const SMTP_GREETING_TIMEOUT_MS = 10_000;
export const SMTP_SOCKET_TIMEOUT_MS = 15_000;

export type MailTransport = Transporter<SMTPTransport.SentMessageInfo>;

export interface SendEmailInput {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export interface SendEmailResult {
  messageId: string;
}

function extractSafeMailErrorCode(error: unknown): string {
  if (error instanceof EnvConfigError) {
    return "ENV_CONFIG_ERROR";
  }
  if (error !== null && typeof error === "object" && "code" in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === "string" && /^[A-Z0-9_]{2,32}$/.test(code)) {
      return code;
    }
  }
  return "EMAIL_SEND_FAILED";
}

/**
 * Creates the single configured nodemailer transport from validated server env.
 * Forces STARTTLS whenever SMTP_SECURE is false.
 */
export function createMailTransport(
  env: ServerEnv = getServerEnv(),
): MailTransport {
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    requireTLS: !env.SMTP_SECURE,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASSWORD,
    },
    connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
    greetingTimeout: SMTP_GREETING_TIMEOUT_MS,
    socketTimeout: SMTP_SOCKET_TIMEOUT_MS,
    logger: false,
    debug: false,
  });
}

async function deliverEmail(
  input: SendEmailInput,
  transport?: MailTransport,
): Promise<SendEmailResult> {
  try {
    const env = getServerEnv();
    const activeTransport = transport ?? createMailTransport(env);
    const info = await activeTransport.sendMail({
      from: env.SMTP_FROM,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html,
    });
    // Log only outcome and messageId; never log recipient, subject, body, or credentials.
    console.info("[email] outcome=sent messageId=%s", info.messageId);
    return { messageId: info.messageId };
  } catch (error: unknown) {
    const safeCode = extractSafeMailErrorCode(error);
    console.error("[email] outcome=failed code=%s", safeCode);
    throw new Error(`Email delivery failed (${safeCode}).`);
  }
}

/** Sends a transactional email and returns its SMTP message ID. */
export async function sendEmail(
  input: SendEmailInput,
  transport?: MailTransport,
): Promise<SendEmailResult> {
  return deliverEmail(input, transport);
}

/**
 * Schedules email delivery through Next.js after() so requests do not wait on SMTP.
 * Failures are logged without sensitive content and never surface to callers.
 */
export function sendEmailInBackground(input: SendEmailInput): void {
  after(async () => {
    try {
      await deliverEmail(input);
    } catch (error: unknown) {
      // Safe outcome/code already logged inside deliverEmail; keep request lifecycle unaffected.
      void error;
    }
  });
}
