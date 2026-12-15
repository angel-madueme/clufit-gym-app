---
trigger: always_on
description: "Use before writing or changing any screen, component or style: which color, spacing, type and shadow variables to use, and what to do when a token is missing."
---

# Design tokens

Load this file before you write or change any screen, component or style.

## Source of truth

- `src/styles/tokens.css` is the single source of truth for colors, spacing, sizes, type, shadows, borders, radius, motion and layout. Read it before you style anything. Why: one file keeps every screen consistent.
- `design-tokens.tokens.json` is a reference that must stay in sync with `tokens.css`. The token tests in `tests/tokens.test.ts` read the JSON and check that sync for the dark `outlineVariant` color; they do not compare every token. Why: the reference must describe the CSS without becoming a second source of truth.
- Never recreate or run `scripts/convert-design-tokens.mjs` (removed after initial conversion). It would overwrite `tokens.css`. Why: any later change to the tokens would be lost.
- DM Sans and Space Grotesk are hosted locally from `src/fonts/` through `next/font/local` in `src/app/layout.tsx`. Font family variables in `tokens.css` prepend `var(--font-space-grotesk)` and `var(--font-dm-sans)`. Keep those variable references when editing `tokens.css`. Why: Next.js font optimization binds the local `@font-face` rules to those variables.
- Change a token only when the developer asks, change it in `tokens.css`, and keep the JSON reference in sync. Why: one token change reaches every screen.

## Colors

- Use color role variables only: `--color-*`. Never use a `--primitive-*` variable in a component or a style. Why: roles carry meaning. Primitives are raw values and break the theme when one changes.
- Never write a hex, rgb or hsl color outside `tokens.css`, except in the favicon at `src/app/icon.svg` and the approved small email theme at `src/server/email/theme.ts`. Icons and email cannot read the page's CSS variables. Keep copied values aligned with their role tokens; every email theme value must be checked against `tokens.css` by a test. This exception does not permit hard-coded colors in app screens. See `email.md`.
- `--color-brand-*` tokens are fixed brand colors. They do not change in dark mode. Use them where a section must look the same in both modes, such as the closing section. Why: brand sections need consistent colors while semantic roles adapt to the device setting.
- The marketing page primary buttons use the `--color-brand-button-*` tokens, which are the same in light and dark; this is a marketing page decision only.
- Write no light or dark theme overrides in a component. The semantic role variables change on `:root` inside `@media (prefers-color-scheme: dark)` in `tokens.css`. Build no theme switch unless asked. Why: dark mode follows the device setting automatically.

## Device settings

- `:root` declares `color-scheme: light dark`. Light values are the default; `@media (prefers-color-scheme: dark)` overrides semantic colors, gradients and shadows on `:root`. Why: the page and browser controls follow the device's light or dark setting.
- `@media (prefers-contrast: more)` strengthens text and border roles in `tokens.css`, with a separate combined media query for dark mode. Why: stronger contrast must work in both modes.
- `@media (forced-colors: active)` sets the focus token to `Highlight`. The home and marketing styles use system color keywords such as `Canvas`, `CanvasText`, `ButtonFace`, `ButtonText`, `Highlight` and `HighlightText`, and remove decorative effects where needed. These accessibility overrides also apply to fixed brand sections. Why: the device's chosen contrast palette takes priority.
- `@media (prefers-reduced-transparency: reduce)` makes glass backgrounds and the modal scrim opaque, gives glass borders an outline role, and removes glass blur through tokens in `tokens.css`. Why: content must remain clear without transparency.
- `@media (prefers-reduced-motion: reduce)` in the marketing styles removes animations and transitions and shows previews in their final state. The client also reads this setting through `useReducedMotion` for scripted motion and the dot grid. Why: CSS and script must both respect the device setting.

## Other values

- Use `--space-*` for spacing, `--sizing-*` for sizes, `--layout-*` for page layout, `--shadow-*` for shadows and `--type-<style>-<property>` for type. Never write the number. Why: a raw number drifts from the design.
- Use `--radius-xs`, `--radius-sm`, `--radius-md`, `--radius-lg` and `--radius-full` for the radius scale, with `--radius-frame` and `--radius-container` for frames and containers. Use `--border-width-thin` for thin borders. Why: corners and borders already have shared tokens.
- Use `--motion-duration-*` for fast, base, slow and menu timing; `--motion-ease-*` for easing; `--motion-distance-*` for movement distances; and `--motion-stagger-step` for stagger timing. Respect reduced motion when using them. Why: motion already has a shared scale.
- Every enter, exit and state change has a motion, and nothing appears or disappears instantly. Use the `--motion-*` tokens. Never animate layout properties such as width, height, top, left, margin or padding on large elements. Reduced motion replaces movement with a short fade or none. Motion never blocks input.
- The `--layout-*` family includes page padding, the default grid gap, container and headline maximum widths, section content spacing, scroll stage length and dot grid CTA dimensions. Reuse these tokens for their named purposes. Why: the current layout values are already defined.
- Use the font family variables for fonts. Never name a font in a component. Why: one change should move the whole app.

## When a token is missing

- Check the existing families in `tokens.css` first, including component tokens for glass cards, icon containers, focus rings and buttons. When a screen needs an unmapped value, stop and ask. Do not hardcode a value or add a variable without approval. Why: a guessed value will not match the design later.
- When the developer asks for a new token, add it to `tokens.css` and keep the JSON reference in sync. A color becomes a role that points at a primitive with `var()`. Why: the role and primitive split stays intact.
