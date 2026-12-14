---
trigger: model_decision
description: "Use for sign-up, verification, passwords, sessions, logout or route guards."
---

# Identity and sessions

Approved authentication decisions replace the former PIN and desk activation design (PRD 6.1, FR-1 to FR-9). The daily gym check in code is unaffected.

## Sign-up and sign-in

- The server matches the submitted six-digit member number and phone number against the same existing gym member record. No match means refusal and no account. Do not create a gym member from sign-up input or disclose which field failed.
- One person has one account linked to one member record. Enforce unique member linkage and normalized email in the database, including concurrent sign-ups. Do not silently relink an existing account.
- Accounts sign in with email and password. Passwords use argon2id, never scrypt or a four-digit PIN. Google sign-in is deferred. Apple waits for an Apple Developer account; a rendered social button is not a working provider.
- Use shared Zod schemas on client and server. Trim surrounding spaces, collapse repeated spaces in text fields and lowercase emails. Preserve name capitalization. Do not trim, collapse or lowercase passwords, codes or opaque tokens as if they were names.
- Phone canonicalization beyond these text rules, password-reset token lifetime, auth rate-limit thresholds and logout scope across devices still need decisions before implementation. Do not invent them.
- `/auth#sign-in` is the default view; sign-up, verify-email and reset-password are conditional views on the same route. `/activate` redirects to `/auth` with HTTP 308. Desk activation codes, PIN login and device re-linking are retired.

## Email verification (FR-2, FR-7)

- Generate a zero-padded six-digit code with Node `crypto.randomInt`. Never use `Math.random`.
- Store only an HMAC-SHA256 hash with `OTP_PEPPER`, linked to the account, expiry and wrong-attempt count. Compare hashes in constant time. Never store or log the plain code, token or email body.
- Codes expire after ten minutes. The server enforces a sixty-second resend wait and at most five wrong attempts; the client countdown is not enforcement. A used, expired or exhausted code cannot verify an email.
- Resend/replacement invalidates the previous challenge; acceptance and attempt changes must be atomic. Additional endpoint rate limits need approval.
- Send verification and welcome emails through nodemailer with Next.js `after()`. Every new account receives its welcome email immediately after creation, without waiting for verification. See `email.md`.

## Unverified dashboard and data access (FR-3)

- An unverified account may open the `/home` dashboard shell. The server data access layer returns no gym member data until email verification succeeds. A hidden widget or client check is insufficient.
- The dashboard shows a banner opening a pop-up with six code boxes, a one-minute resend countdown, resend and close controls. Closing it does not grant access.
- Return only the minimal account/verification state needed for authentication. Do not include attendance, balance, membership, receipts or any other member record in HTML, API responses or client caches for an unverified account.
- Every member data entry point enforces verification before a member query, in addition to the ownership wrapper. Authentication lookups needed for sign-up/session verification stay in `src/server/auth/` and are not general member read APIs.

## Sessions and guards (FR-4 to FR-6, FR-9)

- Issue a fresh cryptographically random opaque token on every sign-in. Store only its hash in `MemberSession`, linked to `User`, with a thirty-day expiry. Never store the raw token in the database or client storage; it belongs only in the cookie.
- Several sessions/devices per account are allowed. Remove browser-device binding and the single-active-session rule. Device hints used for attendance anomaly detection are not authentication credentials.
- Cookies are HttpOnly, Secure and SameSite=Lax. Logout, password reset and account deletion revoke sessions in the database; clearing the cookie alone is insufficient. Logout scope (current or all sessions) needs approval; reset and deletion must invalidate the account's sessions.
- `src/proxy.ts` checks cookie presence only and redirects missing member cookies to `/auth#sign-in`. It does not query the database, verify a token or authorize access. It may inspect presence despite the server cookie-reading boundary.
- `getCurrentUser()` in `src/server/auth/get-current-user.ts` uses `src/server/auth/session.ts` to hash and look up the cookie token, reject expired/revoked sessions, confirm the account still exists and reject locked, banned or scheduled-for-deletion accounts. Pages and API routes call it. The hash construction and use of `SESSION_SECRET` must be agreed before implementation.
- `getCurrentUser()` establishes identity; a mandatory check in the member data access layer enforces `emailVerifiedAt` before returning any member data. Never trust proxy passage, a client member ID or a cached verification flag.
- Keep Origin and JSON checks on auth mutations (FR-9). Rate limit sign-in, sign-up, verification, resend and reset endpoints; new numerical limits need approval rather than reusing retired PIN/activation limits.

## Staff and owner (FR-76)

- Staff and owner routes, cookies and session tables stay separate from member accounts. The member thirty-day session policy does not replace their twelve-hour sessions or fifteen-minute lock after five failures.
- Their passwords also use argon2id. TOTP remains recommended for the owner and optional for staff (existing PRD assumption).
- Their server helpers validate the appropriate role/session; proxy presence alone never authorizes a staff or owner action.

## Required implementation tests

- Mismatched member number/phone or duplicate linkage creates no account; concurrent requests cannot bypass uniqueness.
- Unverified accounts can open the shell but receive no member data, including direct API/private-function calls.
- Code expiry, sixty-second resend wait, five-attempt limit, one-time use and challenge replacement are enforced on the server.
- Multiple devices work; each sign-in issues a new token; expired/revoked tokens and locked, banned or deletion-scheduled users fail server checks.
- Logout/reset/deletion revocation takes effect on the server. Secrets and email bodies never appear in logs.
- `/activate` responds with 308 to `/auth`; a forged cookie passing the proxy cannot bypass `getCurrentUser()`.

Copy for refusals, email, the verification banner and pop-up needs approval. Existing typed copy files are not changed by this decision record.
