import "server-only";
import { authCopy } from "@/content/auth-copy";
import { renderEmailLayout } from "@/server/email/layout";
import type { EmailTemplatePayload } from "@/server/email/templates/test-email";
import { getServerEnv } from "@/server/env";

/**
 * Builds the 5-wrong-password account lock notification email (FR-7, FR-8b),
 * linking to APP_URL + /auth#reset-password. Used for password locks only.
 */
export function buildAccountLockEmail(
  appUrl: string = getServerEnv().APP_URL,
): EmailTemplatePayload {
  const normalizedBase = appUrl.replace(/\/+$/, "");
  const rendered = renderEmailLayout({
    heading: authCopy.lockEmail.heading,
    paragraphs: [authCopy.lockEmail.text],
    actionLink: {
      label: authCopy.lockEmail.button,
      href: `${normalizedBase}/auth#reset-password`,
    },
    footerNote: authCopy.lockEmail.footer,
  });

  return {
    subject: authCopy.lockEmail.subject,
    text: rendered.text,
    html: rendered.html,
  };
}
