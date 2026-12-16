import "server-only";
import { authCopy } from "@/content/auth-copy";
import { getServerEnv } from "@/server/env";
import { renderEmailLayout, type RenderedEmail } from "@/server/email/layout";

/**
 * Builds the account-deletion confirmation email using ACCOUNT_DELETION_GRACE_DAYS
 * so the notice always matches the configured grace period.
 */
export function buildAccountDeletionEmail(
  graceDays: number = getServerEnv().ACCOUNT_DELETION_GRACE_DAYS,
): RenderedEmail & { subject: string } {
  const copy = authCopy.deletionScheduledEmail;
  const rendered = renderEmailLayout({
    heading: copy.heading,
    paragraphs: [copy.formatText(graceDays)],
    footerNote: copy.footer,
  });

  return {
    subject: copy.subject,
    ...rendered,
  };
}
