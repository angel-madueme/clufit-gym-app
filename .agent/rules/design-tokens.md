---
trigger: always_on
description: "Use before writing or changing any screen, component or style: which color, spacing, type and shadow variables to use, and what to do when a token is missing."
---

# Design tokens

Load this file before you write or change any screen, component or style.

## Source of truth

- `src/styles/tokens.css` is the only source for colors, spacing, sizes, type and shadows. Read it before you style anything. Why: one file keeps every screen consistent.
- Ignore `design-tokens.tokens.json`. It was the starting point and nothing reads it now. Why: it goes out of date the moment `tokens.css` changes.
- Never recreate or run `scripts/convert-design-tokens.mjs` (removed after initial conversion). It would overwrite `tokens.css`. Why: any later change to the tokens would be lost.
- Font family variables in `tokens.css` prepend `var(--font-space-grotesk)` and `var(--font-dm-sans)` loaded via `next/font/google` in `src/app/layout.tsx`. Keep those variable references when editing `tokens.css`. Why: Next.js font optimization binds hashed `@font-face` rules to those variables.
- Change a token only when the developer asks, and change it in `tokens.css`. Why: one token change reaches every screen.

## Colors

- Use color role variables only: `--color-*`. Never use a `--primitive-*` variable in a component or a style. Why: roles carry meaning. Primitives are raw values and break the theme when one changes.
- Never write a hex, rgb or hsl color outside `tokens.css`. Why: a raw color skips the design system.
- Write no theme specific styles in a component. The same variable names change under `[data-theme="dark"]`. Build no theme switch unless asked. ASSUMPTION: the PRD does not mention dark mode. Why: the tokens already handle the theme.

## Other values

- Use `--space-*` for spacing, `--sizing-*` for sizes, `--layout-*` for page layout, `--shadow-*` for shadows and `--type-<style>-<property>` for type. Never write the number. Why: a raw number drifts from the design.
- Use the font family variables for fonts. Never name a font in a component. Why: one change should move the whole app.

## When a token is missing

- The design system has no tokens yet for border radius, borders, container max-widths, motion, component styles, feedback and empty states, or data visualization. On the home screen, borders and border radius use `none` (cards are separated with background roles and spacing). When a screen needs any other unmapped value, stop and ask. Do not hardcode a value. Do not add a variable. Why: a guessed value will not match the design later.
- When the developer asks for a new token, add it to `tokens.css`. A color becomes a role that points at a primitive with `var()`. Why: the role and primitive split stays intact.
