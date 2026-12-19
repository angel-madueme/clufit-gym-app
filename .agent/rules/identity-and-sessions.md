---
trigger: model_decision
description: "Use for sign-up, verification, passwords, sessions, logout or route guards."
---

# Identity and sessions

Approved authentication decisions replace the former PIN and desk activation design (PRD 6.1, FR-1 to FR-9). The daily gym check in code is unaffected.

## Sign-up and sign-in

- Sign-up matches a six-digit member number with the trimmed, lowercase email on the same unclaimed Member record. A missing Member.email permits a claim only with ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL=true outside production; the default is false. A stored email mismatch is never bypassed. All matching failures use the existing generic refusal and existing counters; sign-up never writes its typed email onto Member.
- One person has one account linked to one member record. Enforce unique member linkage and normalized email in the database, including concurrent sign-ups. Do not silently relink an existing account.
- Accounts sign in with email and password or Google. Google sign-in is implemented on `feat/google-sign-in` using the existing `OAuthIdentity` table. Apple waits for an Apple Developer account; its rendered social button remains a no-op.
- One shared, action-aware Zod schema validates every form on the client and server; the server always validates again. Trim/collapse ordinary text spaces, lowercase emails and preserve name capitalization. Passwords use only leading/trailing trim, never internal changes; do not apply prose normalization to codes or opaque tokens.
- The shared password rule is 8 to 128 characters after trimming, with at least one uppercase letter, one lowercase letter, one number and one symbol (non-letter, non-digit, non-whitespace; internal spaces allowed), at sign-up and reset. Sign-in only trims and rejects an empty result. Use that same trim everywhere, including password hashing and comparison.
- At sign-up/reset only, perform the server-side Pwned Passwords range check in `security-and-secrets.md`: first five SHA-1 characters only, `Add-Padding: true`, two-second timeout, reject a breach match, allow on service failure with a warning free of password information. Never send the password or run this check at sign-in.
- Sign-out revokes only the current session; password reset uses a single-use one-hour token and revokes every session. These flows are implemented.
- `/auth#sign-in` is the default view; `sign-up`, `reset-password` and `set-password` are conditional views on the same route (with `?token=` stripped from the address bar on `#set-password` load and `Referrer-Policy: no-referrer` on `/auth`). `/activate` redirects to `/auth` with HTTP 308. The `#verify-email` auth view is retired; verification runs only in the `/home` pop-up. Desk activation codes, PIN login and device re-linking are retired.

## Email verification (FR-2, FR-7)

- Generate a zero-padded six-digit code with Node `crypto.randomInt`. Never use `Math.random`.
- Store only an HMAC-SHA256 hash with `OTP_PEPPER`, linked to the account, expiry and wrong-attempt count. Compare hashes in constant time. Never store or log the plain code, token or email body.
- Codes are not generated or emailed at sign-up. Opening the verification pop-up calls an idempotent code-request endpoint (`POST /api/auth/request-code`) that creates and emails a new code only if none exists or the prior challenge is expired or used; while an unexpired, unused code exists, it sends no email and returns the stored resend wait.
- Codes expire after ten minutes. The server enforces a sixty-second resend wait and at most five wrong attempts; the client countdown is not enforcement. A used, expired or exhausted code cannot verify an email, and verifying with no active code fails as expired.
- Resend/replacement invalidates the previous challenge; acceptance and attempt changes must be atomic. Apply the approved IP limit and common 429 response in addition to the challenge limits.
- Send verification and welcome emails through nodemailer with Next.js `after()`. Every new account receives its welcome email immediately after creation, without waiting for verification; verification email sends on pop-up request and resend. See `email.md`.

## Unverified dashboard and data access (FR-3)

- An unverified account may open the `/home` dashboard shell. The server data access layer returns no gym member data until email verification succeeds. A hidden widget or client check is insufficient.
- The dashboard shows a banner opening a pop-up with six code boxes, a one-minute resend countdown, resend and close controls. Closing it does not grant access.
- Return only the minimal account/verification state needed for authentication. Do not include attendance, balance, membership, receipts or any other member record in HTML, API responses or client caches for an unverified account.
- Every member data entry point enforces verification before a member query, in addition to the ownership wrapper. Authentication lookups needed for sign-up/session verification stay in `src/server/auth/` and are not general member read APIs.

## Sessions and guards (FR-4 to FR-6, FR-9)

- Issue a fresh cryptographically random opaque token on every sign-in. Store only its hash in `Session`, linked to `User`, with a thirty-day expiry. Never store the raw token in the database or client storage; it belongs only in the cookie.
- Google provider identities use the existing `OAuthIdentity` model. Google sign-in is implemented on `feat/google-sign-in`; Apple sign-in remains deferred until an Apple Developer account is available.
- Several sessions/devices per account are allowed. Remove browser-device binding and the single-active-session rule. Device hints used for attendance anomaly detection are not authentication credentials.
- Password reset tokens (`PasswordResetToken`) are 32 random bytes (`base64url`), stored only as HMAC-SHA256 hashes with `OTP_PEPPER`, single-use, and valid for one hour. Requesting a reset link always returns the same response, invalidates older unused tokens for that user, limits sends to three per hour and one per sixty seconds per email, and completes token/email work via `after()`. Completing a reset sets the new argon2id hash, marks the token used, removes the user's other reset tokens, revokes all sessions for the user, clears `failedLogins` and `lockedUntil`, clears the session cookie without signing in, and sends a password-changed email via `after()`.
- `src/proxy.ts` checks cookie presence only and redirects missing member cookies to `/auth#sign-in`. It does not query the database, verify a token or authorize access. It may inspect presence despite the server cookie-reading boundary.
- `getCurrentUser()` in `src/server/auth/get-current-user.ts` uses `src/server/auth/session.ts` to hash and look up the cookie token, reject expired/revoked sessions, confirm the account still exists and reject locked, banned or scheduled-for-deletion accounts. Pages and API routes call it. Session tokens are 32 random bytes encoded as base64url, stored as HMAC-SHA256 hashes with `SESSION_SECRET`.
- `getCurrentUser()` establishes identity; a mandatory check in the member data access layer enforces `emailVerifiedAt` before returning any member data. Never trust proxy passage, a client member ID or a cached verification flag.
- Keep Origin and JSON checks on auth mutations (FR-9). All six form actions use server rate limiting: sign-up, sign-in, code verification, code resend, forgot password and reset password.

## Form limits and lock notification (FR-8b)

- Per IP: twenty failed attempts per fifteen minutes, held in memory behind one small server function. Put numerical limits in constants in one place and keep the store replaceable with Redis/shared storage when hosting is chosen. No Redis installation or scheduler is authorized here.
- Per account: persist `User.failedLogins` and `User.lockedUntil`; five wrong passwords cause a one-hour block. Sign-up matching failures are counted by member number with the same five-attempt, one-hour rule. Updates and lock checks must be atomic and server-enforced.
- Return HTTP 429 and `Retry-After` when a limit is hit. The same plain, copy-approved message is used for every kind of limit; responses must not reveal whether an account exists.
- Only one helper reads the IP from the host-set header. Document its exact trusted header and proxy guarantees in a comment once hosting is decided; never trust arbitrary forwarded headers by default.
- Send an account-lock email through nodemailer and Next.js `after()` to the member's stored account email. Never log passwords, codes, tokens or the full email body.
- Sign-up refusal counts live in the existing `MemberSignupAttempt` row, not a fabricated account or the gym member record. A refused sign-up sends no lock email. Keep the existing counter reset on successful authentication and after lock expiry.

## Staff and owner (FR-76)

- Staff and owner routes, cookies and session tables stay separate from member accounts. The member thirty-day session policy does not replace their twelve-hour sessions or fifteen-minute lock after five failures.
- Their passwords also use argon2id. TOTP remains recommended for the owner and optional for staff (existing PRD assumption).
- Their server helpers validate the appropriate role/session; proxy presence alone never authorizes a staff or owner action.

## Required implementation tests

- Mismatched member number/email or duplicate linkage creates no account; concurrent requests cannot bypass uniqueness.
- Unverified accounts can open the shell but receive no member data, including direct API/private-function calls.
- Code expiry, sixty-second resend wait, five-attempt limit, one-time use and challenge replacement are enforced on the server.
- Multiple devices work; each sign-in issues a new token; expired/revoked tokens and locked, banned or deletion-scheduled users fail server checks.
- Logout/reset/deletion revocation takes effect on the server. Secrets and email bodies never appear in logs.
- `/activate` responds with 308 to `/auth`; a forged cookie passing the proxy cannot bypass `getCurrentUser()`.
- Shared client/server validation trims password ends identically, preserves internal characters, applies full rules only at sign-up/reset, and always revalidates on the server.
- Breach matching uses only a five-character prefix with padding; a hit refuses, while service failure/timeout permits a valid password and logs no password information.
- Each form action is IP-limited; per-account/member-number limits, one-hour locks, generic 429/Retry-After and lock emails follow the approved policy without account enumeration.

Copy for refusals, email, the verification banner and pop-up needs approval. Existing typed copy files are not changed by this decision record.
New copy approval is also required for breached-password refusal, the shared limit message, revised password requirements and the account-lock email subject/body.

## Public throttle parity

- Sign-in also counts failures for every normalized email in a bounded in-memory store keyed only by its SHA-256 digest. Five failures within one hour start a one-hour public cooldown; known and unknown addresses receive identical status, body and Retry-After behavior. Persistent account locks still refuse access, including after a process restart; they never independently reveal account existence through a different public response. Unknown addresses receive dummy password verification and no lock email.
- Sign-up atomically counts refusals in the existing MemberSignupAttempt row. The refusal that reaches five returns the existing generic rate-limit response with HTTP 429 and Retry-After; other matching failures keep the generic refusal.

Phone is not a sign-up field. Optional phone collection is deferred to settings, outside this branch; Member.phone remains the gym record.

## Account deletion confirmation (FR-5)

Deletion requires typing the signed-in account email, trimmed and lowercased on both sides. A mismatch returns 400 INVALID_CONFIRMATION and writes nothing. No password verification or login counter changes occur in this flow.
Typing the account email guards against accidental clicks and is not a security check. The thirty-day grace period, confirmation email and later staff cancellation option cover the risk; staff cancellation is future work, not implemented here.
