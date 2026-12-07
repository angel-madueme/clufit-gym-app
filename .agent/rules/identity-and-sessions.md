---
trigger: model_decision
description: "Use for any change to activation, PINs, member sessions, staff or owner login or route guards."
---

# Identity and sessions

Load this file for any change to activation, PINs, member sessions, staff or owner login or route guards.

## Activation codes (FR-1, FR-2)

- The desk issues a code only in person, after checking the member's gym card or photo ID. The staff screen requires a tick that says "identity checked in person." There is no remote issue. Why: a code is the only proof the member is who she says she is.
- A code has eight characters from this alphabet: `ABCDEFGHJKMNPQRTUVWXYZ23456789`. It never holds 0, O, 1, I, L or S. Why: a code read aloud must not be misheard.
- The system generates the code and shows it once.
- Store only an HMAC-SHA256 hash of the code, keyed with `ACTIVATION_PEPPER`. Why: a stolen database must not reveal live codes.
- A code expires 72 hours after issue or on first use. It can never be used twice. ASSUMPTION: 72 hours, so a Friday evening code still works on Sunday.

## PIN (FR-3)

- On a valid code the member reads the privacy notice and accepts it, then sets a four digit PIN. See `.agent/rules/privacy.md`.
- Store the PIN as a scrypt hash mixed with `PIN_PEPPER`. Why: four digits have only ten thousand values, so the pepper is what protects a stolen database.
- The plain PIN is never stored, logged or returned in any response or error. Why: a PIN in a log is a PIN leaked.
- The error for a bad code never says which part failed. Why: it would help a guesser.

## Member sessions (FR-4 to FR-7)

- One member has one active session. Activating on a second device revokes the first. Treat the browser device ID as a hint, not proof. The real protection is that a new binding needs a code from the desk. ASSUMPTION. Why: a web app has no hardware ID, and a member can clear her storage.
- Re linking needs a fresh code from the desk. There is no self service reset, no SMS, no email and no remote code. Why: remote recovery is a takeover route.
- A session lasts 90 days from last use. The member re enters her PIN after seven days idle and always before a payment. Why: a lost phone should not be able to pay.
- Five wrong PINs in a row lock the account for 15 minutes. Ten wrong PINs in 24 hours revoke the session and need a fresh code. After ten wrong PINs the session is gone. Why: it stops guessing.
- The session secret is `SESSION_SECRET`. Only `src/server/auth/session.ts` reads the session cookie. Why: one reader means no route can trust a member ID from anywhere else.

## Activation limits (FR-8)

The activation endpoint allows 10 failed attempts per hour per IP address and 100 failed attempts per day across the gym. After the limit it refuses without checking the code. ASSUMPTION: these limits. Why: a mobile network shares one IP across many phones, so the limit is loose enough for real use and tight enough to stop guessing.

## Cookies and requests (FR-9)

The cookie flags, the Origin check and the JSON content type check are in `.agent/rules/security-and-secrets.md`. Every POST route here follows them.

## Staff and owner login (FR-76)

- Staff and owner use separate routes (`/staff`, `/owner`), separate guard logic in `src/proxy.ts` (Next.js 16 Proxy, replacing `middleware.ts`), a separate cookie and a separate session table. They are never reachable from the member app. Why: staff screens hold powers a member must never reach.
- Login is email and password, hashed with scrypt. A session lasts 12 hours. Five failures lock the account for 15 minutes.
- The owner account should add an authenticator app code (TOTP). It is optional for staff. ASSUMPTION. Why: the owner login controls approvals and payment backdating, and TOTP costs nothing.

## Screens with no session

A visitor with no session sees only the activation screen. Wording is in `.agent/rules/member-copy.md`.

## Tests

- A code cannot be used twice.
- A member cannot hold two active sessions.
- The PIN never appears in a log or an error.
- The eleventh failed activation from one IP in an hour is refused without checking the code.
