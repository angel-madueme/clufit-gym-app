import "server-only";
import { authCopy } from "@/content/auth-copy";
import { renderEmailLayout } from "@/server/email/layout";
import type { EmailTemplatePayload } from "@/server/email/templates/test-email";

/**
 * Builds the 6-digit email verification message (FR-2, FR-7).
 * Intentionally contains no link.
 */
export function buildVerificationEmail(code: string): EmailTemplatePayload {
  const rendered = renderEmailLayout({
    heading: authCopy.verificationEmail.heading,
    paragraphs: [authCopy.verificationEmail.text],
    codeDisplay: code,
    afterContentParagraphs: [authCopy.verificationEmail.expiry],
    footerNote: authCopy.verificationEmail.footer,
  });

  return {
    subject: authCopy.verificationEmail.subject,
    text: rendered.text,
    html: rendered.html,
  };
}
