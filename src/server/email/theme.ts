import "server-only";

/**
 * Approved copied token subset for transactional email HTML (email.md, design-tokens.md).
 * Email clients cannot evaluate CSS variables; values are checked against src/styles/tokens.css by tests.
 */
export const EMAIL_THEME_COLORS = {
  "--color-brand-primary": "#315BEA",
  "--color-brand-white": "#FFFFFF",
  "--color-background": "#F5F7FF",
  "--color-surface": "#FFFFFF",
  "--color-on-surface": "#19233F",
  "--color-on-surface-variant": "#404752",
  "--color-outline-variant": "#CFD6E3",
} as const;

export const EMAIL_THEME_FONTS = {
  "--type-family-brand": '"Space Grotesk", sans-serif',
  "--type-family-ui": '"DM Sans", sans-serif',
} as const;

export const EMAIL_THEME_RADII = {
  "--radius-container": "12px",
} as const;

export const emailTheme = {
  colors: {
    brandPrimary: EMAIL_THEME_COLORS["--color-brand-primary"],
    brandWhite: EMAIL_THEME_COLORS["--color-brand-white"],
    background: EMAIL_THEME_COLORS["--color-background"],
    surface: EMAIL_THEME_COLORS["--color-surface"],
    onSurface: EMAIL_THEME_COLORS["--color-on-surface"],
    onSurfaceVariant: EMAIL_THEME_COLORS["--color-on-surface-variant"],
    outlineVariant: EMAIL_THEME_COLORS["--color-outline-variant"],
  },
  fonts: {
    brand: EMAIL_THEME_FONTS["--type-family-brand"],
    ui: EMAIL_THEME_FONTS["--type-family-ui"],
  },
  radii: {
    container: EMAIL_THEME_RADII["--radius-container"],
  },
} as const;
