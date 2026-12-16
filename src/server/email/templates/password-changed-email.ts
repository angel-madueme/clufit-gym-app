import "server-only";
import { authCopy } from "@/content/auth-copy";
import { renderEmailLayout } from "@/server/email/layout";
import type { EmailTemplatePayload } from "@/server/email/templates/test-email";
import { getServerEnv } from "@/server/env";

/**
 * Builds the security notification email sent after a successful password reset,
 * linking to APP_URL/auth#reset-password.
 */
export function buildPasswordChangedEmail(
  appUrl: string = getServerEnv().APP_URL,
): EmailTemplatePayload {
  const normalizedBase = appUrl.replace(/\/+$/, "");
  const rendered = renderEmailLayout({
    heading: authCopy.passwordChangedEmail.heading,
    paragraphs: [authCopy.passwordChangedEmail.text],
    actionLink: {
      label: authCopy.passwordChangedEmail.button,
      href: `${normalizedBase}/auth#reset-password`,
    },
    footerNote: authCopy.passwordChangedEmail.footer,
  });

  return {
    subject: authCopy.passwordChangedEmail.subject,
    text: rendered.text,
    html: rendered.html,
  };
}
