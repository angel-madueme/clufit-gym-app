import "server-only";
import { authCopy } from "@/content/auth-copy";
import { renderEmailLayout } from "@/server/email/layout";
import type { EmailTemplatePayload } from "@/server/email/templates/test-email";
import { getServerEnv } from "@/server/env";

/**
 * Builds the account creation welcome email (FR-7) linking to APP_URL.
 */
export function buildWelcomeEmail(
  appUrl: string = getServerEnv().APP_URL,
): EmailTemplatePayload {
  const rendered = renderEmailLayout({
    heading: authCopy.welcomeEmail.heading,
    paragraphs: [authCopy.welcomeEmail.text],
    actionLink: {
      label: authCopy.welcomeEmail.button,
      href: appUrl,
    },
    footerNote: authCopy.welcomeEmail.footer,
  });

  return {
    subject: authCopy.welcomeEmail.subject,
    text: rendered.text,
    html: rendered.html,
  };
}
