---
trigger: always_on
description: "Use for any change that touches keys, env files, auth, cookies, webhooks, input handling or logging. Secrets, request checks and log rules."
---

# Security and secrets

Load this file for any change that touches keys, env files, auth, cookies, webhooks, input handling or logging.

## Secrets

- Never read, print, log, echo or commit the value of a secret. This covers keys, tokens, passwords, PINs, codes and cookie values. Why: a value that enters the chat, a log or a commit is leaked for good.
- Do not open any `.env` file. You may open `.env.example`. Why: the example gives every name you need. The real file holds values you must never see.
- Never hardcode a secret in code, tests, comments or docs. Why: code gets copied, committed and shared.
- Secrets live in environment variables. One config module reads them, checks each one is present at startup and fails fast when one is missing. No other file reads the environment. Why: a missing key then fails at startup, not in the middle of a payment. One reader is also easy to audit.
- A secret never reaches the browser. In Next.js only variables that start with `NEXT_PUBLIC_` reach the client. Never give a secret that prefix. Why: anything in the client bundle is public.
- If a secret shows up in output, a log or a commit, stop and tell the developer at once. Why: a leaked key must be replaced quickly.

## The .env.example file

- It lists every variable name and no real value. Why: the file can be shared and committed safely.
- Group the names by purpose. Give each group a short title and one plain sentence describing it. Put a blank line between groups. Why: the developer can scan it and fill it in without guessing.
- Add a new variable in the same change that first uses it. Why: a missing line breaks setup for the next person.

## Requests and input

- Every route handler starts with a check: a session, a secret header or a signature. A route with no check carries a comment that says why it is public. Why: a forgotten check is an open door.
- Validate every input on the server: type, length and allowed values. Why: the client can send anything.
- Check that the Origin header matches the app URL on every request that changes data. Why: it stops other sites from making a member's browser send requests.
- Cookies are HttpOnly, Secure and SameSite=Lax. Why: scripts cannot read them, they travel only over HTTPS, and other sites cannot attach them to side requests.
- Apply the approved server form limits below to sign-up, sign-in, code verification, code resend, forgot password and reset password. The existing ten-minute verification expiry, five wrong-code attempts and sixty-second resend wait still apply independently.
- Compare secrets and signatures with a constant time comparison. Why: an ordinary comparison leaks timing hints.
- Hash all passwords with argon2id, including staff/owner passwords. This replaces scrypt; never store or log a plain password. Parameter choices require review before implementation.
- Use the one shared, action-aware Zod schema on the client and server for every form; the server always parses again. Normalize ordinary text spaces, lowercase emails and preserve name capitalization. Password normalization follows the exact policy below; codes and opaque tokens are not prose to transform.
- Verification codes use `crypto.randomInt` and HMAC-SHA256 with `OTP_PEPPER`. Sessions use fresh random opaque tokens, hash-only database storage, thirty-day member expiry and multiple devices. Logout/reset/deletion revoke server sessions. Never put secrets in client storage.
- `src/proxy.ts` checks cookie presence only. Pages/API routes call `getCurrentUser()` for hashed-session/account checks; the member data access layer additionally requires verified email. Missing, expired, revoked, locked, banned and deletion-scheduled identities must not expose member data.
- Verify a third party webhook on the raw request body before any write. A bad signature changes nothing. Why: anyone can post to a public URL.
- Never render user text as raw HTML. Why: it stops script injection.

## Shared password policy (FR-8a)

- Define the password transform and rules once in the shared Zod schema at `src/validation/auth.ts`. Do not maintain separate copies in views, routes, hashing helpers or reset handlers.
- Trim only spaces at the start and end. Never change any character, spacing or case inside the password. Apply the same trim before validation, breached-password hashing, argon2id hashing and sign-in comparison.
- At sign-up and password reset, the trimmed password must have 8 to 128 characters, including at least one uppercase letter, one lowercase letter, one number and one symbol (any character that is not a letter, a digit or whitespace; internal spaces are allowed).
- At sign-in, only trim and require a nonempty result. Do not apply the sign-up length/strength rules or the breached-password lookup at sign-in.
- The earlier blanket rule to leave passwords completely unchanged is superseded. The rule against normalizing codes and opaque tokens remains.

## Breached-password check (FR-8a)

- On the server, after shared validation, check sign-up and password reset only against Have I Been Pwned Pwned Passwords' range API using k-anonymity. Never call it on each keystroke or at sign-in.
- Compute SHA-1 of the trimmed password locally and send only the first five hexadecimal characters. Never send the password, full digest, suffix, email, member number or other account details. Match the remaining digest suffix locally against the returned range; padding entries must not count as a breach match.
- Send `Add-Padding: true`. Set a two-second timeout. A valid breach match refuses the password, with copy still needing approval.
- If the service fails or times out, allow a password that otherwise passes validation. Log a warning containing no password information: no password, length, hash, prefix, suffix, response body or raw error/URL carrying a prefix. This fail-open decision applies only to this external check, never to validation, identity, verification or rate limits.
- Keep this asynchronous network check behind one server-only boundary; shared/client Zod code must not import secrets or a server network helper. SHA-1 is used only for the range protocol; stored passwords still use argon2id.

## Server form rate limits (FR-8b)

- Cover all six actions: sign-up, sign-in, code verification, code resend, forgot password and reset password. Client checks never replace these server limits.
- Per IP: twenty failed attempts per fifteen minutes. Keep counters in process memory behind one small function, with the approved numbers defined as constants in one place. The store must be replaceable with a shared store such as Redis when hosting is decided; do not install it now or silently use the existing database `RateLimit` table for IP counts.
- In-memory counts are local to the running process and reset on restart; several instances do not share a global count. Record this limitation when choosing hosting and moving to a shared store.
- Per `User`: five wrong passwords block the account for one hour. Persist `failedLogins` and `lockedUntil` in the database, update atomically and enforce the lock server-side, including `getCurrentUser()`. Do not put this account lock solely in the IP memory store.
- Count failed sign-up membership matches atomically in the existing `MemberSignupAttempt` row for the submitted gym/member number, with the same five-attempt, one-hour policy. Never create a login or change the gym member record to hold a refusal counter. A refused sign-up sends no lock email.
- When any limit is hit, return HTTP 429 with a `Retry-After` header reflecting the applicable remaining wait. Use the same plain message for every limit, including code resend cooldowns, without revealing account existence. Its exact wording needs approval.
- Obtain IP addresses through one server helper only, using the header set by the chosen host. The helper must contain a clear trust-boundary comment identifying the header and the host's overwrite/forwarding guarantees. Hosting/header choice is pending: do not assume an arbitrary caller-supplied forwarded header is trustworthy.
- Email the member when their account enters the locked state, using the existing nodemailer/`after()` boundary and stored account email. Do not email an untrusted address from a refused sign-up. Lock-email subject/body need copy approval.
- Wrong-code attempt limits are challenge limits, not wrong-password account locks. Keep the existing OTP policy alongside the IP and account limits. The separate Staff/FR-76 lock policy is not silently replaced by the member `User` policy.
- Keep the existing counter reset on successful authentication and after lock expiry; do not revive retired PIN/activation limits.

## Email and account lifecycle

- SMTP uses nodemailer only and Next.js `after()`; settings live in the server environment. Never add another email library. A welcome email is sent immediately after every successful account creation, even before verification. See `email.md`.
- Never log passwords, codes, tokens or full email bodies, including lock alerts. A small email theme may copy color values because email cannot read CSS variables; a test must compare them to `tokens.css`. App screen styles keep the normal no-hex rule.
- Account soft deletion revokes sessions immediately and blocks `getCurrentUser()`. After `ACCOUNT_DELETION_GRACE_DAYS` (approved thirty days), a protected daily purge removes credentials only and preserves gym/financial records. See `account-deletion.md`.

## Logging

- Log IDs and outcomes. Never log request bodies that may hold passwords, PINs, codes, tokens or card data. Why: logs are copied around and kept for a long time.
- Error responses show a fixed message. They never show stack traces, query text or raw error messages. Why: details help attackers and confuse users.

## Public throttle parity

- Sign-in also counts failures for every normalized email in a bounded in-memory store keyed only by its SHA-256 digest. Five failures within one hour start a one-hour public cooldown; known and unknown addresses receive identical status, body and Retry-After behavior. Persistent account locks still refuse access, including after a process restart; they never independently reveal account existence through a different public response. Unknown addresses receive dummy password verification and no lock email.
- Sign-up atomically counts refusals in the existing MemberSignupAttempt row. The refusal that reaches five returns the existing generic rate-limit response with HTTP 429 and Retry-After; other matching failures keep the generic refusal.

## Development-only member claims

- ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL defaults to false and accepts only boolean true/false configuration. It permits an unclaimed member number without a gym email to be used for local testing; it never bypasses a stored email mismatch. src/server/env.ts validates it, and src/instrumentation.ts rejects production startup when it is true. Never enable it in production. A claim writes only User.email, never Member.email.

## Google OAuth

- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` are optional as a pair. If exactly one is configured, Google sign-in is disabled, app startup continues, and one fixed warning is logged without either value. Google routes use the normal fixed sign-in failure path.
- Google sign-in is implemented on `feat/google-sign-in` using the existing `OAuthIdentity` table. Use built-in fetch and Node crypto only. Start uses cryptographic state, nonce and S256 PKCE; its signed state cookie expires after ten minutes. The callback has no browser-controlled return URL, exchanges the code with a five-second timeout, validates Google ID-token claims and verified email, and uses a signed fifteen-minute pending cookie for member-number completion.
- Never log OAuth codes, access/ID tokens, provider subjects, email addresses, names, cookie values or raw provider errors. Log fixed outcome codes only. Fail callback requests to the same `/auth?google=error#sign-in` location. Apple sign-in remains deferred until an Apple Developer account is available.
