---
trigger: model_decision
description: "Use for authentication email, SMTP, templates or background delivery."
---

# Email

Approved auth email is an exception to the ban on proactive messages (PRD FR-7). Reminders, nudges and marketing campaigns remain out of scope.

- Always use nodemailer through `src/server/email/`. Never add another email library or a Resend SDK/key. SMTP settings come through the server environment/config module, never the client.
- Variables: `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`. Keep `.env.example` grouped and placeholder-only. Never open `.env` or print its values.
- Use Next.js `after()` for background sends after the relevant server action/request. It is not a scheduled job or a durable queue; delivery retries/failure policy must be decided before implementation.
- Send a welcome email to every new account immediately after creation, including an unverified account; sign-up does not send a verification code. A refused/duplicate sign-up creates no account and sends no welcome email. Verification email sends when the verification pop-up requests a code (if no active code exists) and on resend; password reset, password-changed and account deletion confirmation emails also use this boundary.
- Send an account-lock notification through the same nodemailer/`after()` boundary when a member account is locked after five wrong passwords, using the stored account email (never an untrusted address from a refused sign-up). Do not send this email for member-number matching blocks at sign-up until separate member-number copy is approved.
- Never log a password, code, reset token, session token, SMTP credential or full email body. Log only fixed outcome metadata; never log the SMTP message id.
- Email cannot read CSS variables. A small theme at `src/server/email/theme.ts` may copy needed role color values, font families and raw px token values (including the container radius) from `src/styles/tokens.css`. This is an approved no-hex exception for email only; it does not permit hard-coded colors in app screens.
- Add an implementation test comparing every copied theme color to its named role in `tokens.css`. Do not create the theme or test during a documents-only task.
- Template subjects, bodies, preheaders, button labels and plain-text alternatives need copy approval. Do not write new user-facing email copy or alter legal/auth copy as part of infrastructure work.
