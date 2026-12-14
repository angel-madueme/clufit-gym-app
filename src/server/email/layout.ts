import "server-only";
import { emailTheme } from "@/server/email/theme";

export interface EmailLayoutInput {
  heading: string;
  paragraphs: readonly string[];
  footerNote?: string;
}

export interface RenderedEmail {
  text: string;
  html: string;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

/**
 * Renders a plain base transactional email in both HTML and plain-text formats.
 */
export function renderEmailLayout(input: EmailLayoutInput): RenderedEmail {
  const textParts = ["Clufit", "", input.heading, "", ...input.paragraphs];
  if (input.footerNote) {
    textParts.push("", input.footerNote);
  }

  const paragraphHtml = input.paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px 0;font-family:${emailTheme.fonts.ui};font-size:16px;line-height:1.5;color:${emailTheme.colors.onSurface};">${escapeHtml(paragraph)}</p>`,
    )
    .join("");

  const footerHtml = input.footerNote
    ? `<p style="margin:24px 0 0 0;padding-top:16px;border-top:1px solid ${emailTheme.colors.outlineVariant};font-family:${emailTheme.fonts.ui};font-size:13px;line-height:1.5;color:${emailTheme.colors.onSurfaceVariant};">${escapeHtml(input.footerNote)}</p>`
    : "";

  const html = [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(input.heading)}</title>`,
    "</head>",
    `<body style="margin:0;padding:24px 16px;background-color:${emailTheme.colors.background};color:${emailTheme.colors.onSurface};font-family:${emailTheme.fonts.ui};">`,
    `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:560px;margin:0 auto;background-color:${emailTheme.colors.surface};border:1px solid ${emailTheme.colors.outlineVariant};border-radius:12px;">`,
    "<tr>",
    `<td style="padding:24px 24px 16px 24px;border-bottom:1px solid ${emailTheme.colors.outlineVariant};background-color:${emailTheme.colors.brandPrimary};border-radius:12px 12px 0 0;">`,
    `<span style="font-family:${emailTheme.fonts.brand};font-size:20px;font-weight:700;letter-spacing:-0.02em;color:${emailTheme.colors.brandWhite};">Clufit</span>`,
    "</td>",
    "</tr>",
    "<tr>",
    '<td style="padding:24px;">',
    `<h1 style="margin:0 0 16px 0;font-family:${emailTheme.fonts.brand};font-size:24px;line-height:1.25;font-weight:700;color:${emailTheme.colors.onSurface};">${escapeHtml(input.heading)}</h1>`,
    paragraphHtml,
    footerHtml,
    "</td>",
    "</tr>",
    "</table>",
    "</body>",
    "</html>",
  ].join("");

  return {
    text: textParts.join("\n"),
    html,
  };
}
