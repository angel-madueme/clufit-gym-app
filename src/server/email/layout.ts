import "server-only";
import { emailTheme } from "@/server/email/theme";

export interface EmailLayoutActionLink {
  label: string;
  href: string;
}

export interface EmailLayoutInput {
  heading: string;
  paragraphs: readonly string[];
  codeDisplay?: string;
  afterContentParagraphs?: readonly string[];
  actionLink?: EmailLayoutActionLink;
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

function toInlineFontStyle(fontStack: string): string {
  // Replace double quotes around font names so double-quoted style="..." attributes are never terminated early.
  return fontStack.replaceAll('"', "'");
}

function renderParagraphsHtml(
  paragraphs: readonly string[],
  uiFont: string,
): string {
  return paragraphs
    .map(
      (paragraph) =>
        `<p style="margin:0 0 16px 0;font-family:${uiFont};font-size:16px;line-height:1.5;background-color:${emailTheme.colors.surface};color:${emailTheme.colors.onSurface};">${escapeHtml(paragraph)}</p>`,
    )
    .join("");
}

/**
 * Renders a plain base transactional email in both HTML and plain-text formats.
 */
export function renderEmailLayout(input: EmailLayoutInput): RenderedEmail {
  const brandFont = toInlineFontStyle(emailTheme.fonts.brand);
  const uiFont = toInlineFontStyle(emailTheme.fonts.ui);

  const textParts = ["Clufit", "", input.heading, "", ...input.paragraphs];
  if (input.codeDisplay) {
    textParts.push("", input.codeDisplay);
  }
  if (input.afterContentParagraphs && input.afterContentParagraphs.length > 0) {
    textParts.push("", ...input.afterContentParagraphs);
  }
  if (input.actionLink) {
    textParts.push("", `${input.actionLink.label}: ${input.actionLink.href}`);
  }
  if (input.footerNote) {
    textParts.push("", input.footerNote);
  }

  const codeHtml = input.codeDisplay
    ? `<p style="margin:0 0 16px 0;padding:16px 20px;border:1px solid ${emailTheme.colors.outlineVariant};border-radius:8px;background-color:${emailTheme.colors.background};color:${emailTheme.colors.onSurface};font-family:${brandFont};font-size:32px;line-height:1.2;font-weight:700;letter-spacing:0.2em;text-align:center;">${escapeHtml(input.codeDisplay)}</p>`
    : "";

  const afterParagraphsHtml = input.afterContentParagraphs
    ? renderParagraphsHtml(input.afterContentParagraphs, uiFont)
    : "";

  const actionLinkHtml = input.actionLink
    ? `<p style="margin:0 0 16px 0;background-color:${emailTheme.colors.surface};"><a href="${escapeHtml(input.actionLink.href)}" style="display:inline-block;padding:12px 24px;border-radius:8px;background-color:${emailTheme.colors.brandPrimary};color:${emailTheme.colors.brandWhite};font-family:${uiFont};font-size:16px;font-weight:600;line-height:1.25;text-decoration:none;"><span style="color:${emailTheme.colors.brandWhite};text-decoration:none;">${escapeHtml(input.actionLink.label)}</span></a></p>`
    : "";

  const footerHtml = input.footerNote
    ? `<p style="margin:24px 0 0 0;padding-top:16px;border-top:1px solid ${emailTheme.colors.outlineVariant};font-family:${uiFont};font-size:13px;line-height:1.5;background-color:${emailTheme.colors.surface};color:${emailTheme.colors.onSurfaceVariant};">${escapeHtml(input.footerNote)}</p>`
    : "";

  const html = [
    "<!DOCTYPE html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${escapeHtml(input.heading)}</title>`,
    "</head>",
    `<body bgcolor="${emailTheme.colors.background}" style="margin:0;padding:24px 16px;background-color:${emailTheme.colors.background};color:${emailTheme.colors.onSurface};font-family:${uiFont};">`,
    `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" bgcolor="${emailTheme.colors.surface}" style="max-width:560px;margin:0 auto;background-color:${emailTheme.colors.surface};color:${emailTheme.colors.onSurface};border:1px solid ${emailTheme.colors.outlineVariant};border-radius:${emailTheme.radii.container};">`,
    "<tr>",
    `<td bgcolor="${emailTheme.colors.brandPrimary}" style="padding:24px 24px 16px 24px;border-bottom:1px solid ${emailTheme.colors.outlineVariant};background-color:${emailTheme.colors.brandPrimary};color:${emailTheme.colors.brandWhite};border-radius:${emailTheme.radii.container} ${emailTheme.radii.container} 0 0;">`,
    `<span style="display:inline-block;margin:0;font-family:${brandFont};font-size:20px;font-weight:700;letter-spacing:-0.02em;background-color:${emailTheme.colors.brandPrimary};color:${emailTheme.colors.brandWhite};text-decoration:none;">Clufit</span>`,
    "</td>",
    "</tr>",
    "<tr>",
    `<td bgcolor="${emailTheme.colors.surface}" style="padding:24px;background-color:${emailTheme.colors.surface};color:${emailTheme.colors.onSurface};border-radius:0 0 ${emailTheme.radii.container} ${emailTheme.radii.container};">`,
    `<h1 style="margin:0 0 16px 0;font-family:${brandFont};font-size:24px;line-height:1.25;font-weight:700;background-color:${emailTheme.colors.surface};color:${emailTheme.colors.onSurface};">${escapeHtml(input.heading)}</h1>`,
    renderParagraphsHtml(input.paragraphs, uiFont),
    codeHtml,
    afterParagraphsHtml,
    actionLinkHtml,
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
