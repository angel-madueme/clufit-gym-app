import "server-only";
import { authCopy } from "@/content/auth-copy";
import { renderEmailLayout } from "@/server/email/layout";
import type { EmailTemplatePayload } from "@/server/email/templates/test-email";
import { getServerEnv } from "@/server/env";

/**
 * Builds the 1-hour single-use password reset email linking to
 * APP_URL/auth?token=<token>#set-password.
 */
export function buildResetEmail(
  token: string,
  appUrl: string = getServerEnv().APP_URL,
): EmailTemplatePayload {
  const normalizedBase = appUrl.replace(/\/+$/, "");
  const resetHref = `${normalizedBase}/auth?token=${encodeURIComponent(token)}#set-password`;
  const rendered = renderEmailLayout({
    heading: authCopy.resetEmail.heading,
    paragraphs: [authCopy.resetEmail.text],
    actionLink: {
      label: authCopy.resetEmail.button,
      href: resetHref,
    },
    footerNote: authCopy.resetEmail.footer,
  });

  return {
    subject: authCopy.resetEmail.subject,
    text: rendered.text,
    html: rendered.html,
  };
}
