import "server-only";
import { renderEmailLayout } from "@/server/email/layout";

export interface EmailTemplatePayload {
  subject: string;
  text: string;
  html: string;
}

/**
 * Development-only SMTP verification email template (kept outside member-copy.md).
 */
export function buildTestEmail(): EmailTemplatePayload {
  const rendered = renderEmailLayout({
    heading: "Clufit SMTP test",
    paragraphs: [
      "This is a development test email from Clufit.",
      "If you received this message, your SMTP transport settings are working.",
    ],
    footerNote: "Sent by the Clufit local SMTP verification script.",
  });

  return {
    subject: "Clufit SMTP test",
    text: rendered.text,
    html: rendered.html,
  };
}
