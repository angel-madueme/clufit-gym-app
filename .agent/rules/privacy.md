---
trigger: always_on
description: "Use for any change that reads, writes, logs or sends member data: private records, the ownership wrapper, consent, retention and exit."
---

# Privacy

Load this file for any change that reads, writes, logs or sends member data.

## Private and shared records

- A private record belongs to one member. A shared record is a card, the same for everyone. Why: the two kinds follow opposite rules. Cards may be searched. Private rows may not.
- Private models: `Member`, `User`, `Session`, `EmailVerificationCode`, `PasswordResetToken`, `OAuthIdentity`, `MemberSignupAttempt`, `CheckIn`, `LedgerEntry`, `Payment`, `PaymentAttempt`, `MembershipChange`, `QuestionLog`, `PrivateAccessLog`, `WrongAnswerReport`, `Handoff`. `ActivationCode` is retired.
- Adding a private model means adding it to this list and to the ESLint ban on retrieval code (PRD 8.3, 9.3). Why: the list is what the build checks. A model missing from it can leak.

## Reading private records

- The member ID comes from the validated server account/session only. `getCurrentUser()` uses `src/server/auth/session.ts` for cookie/token validation; `src/proxy.ts` may check presence only. Ignore a member ID in a request body (FR-23).
- Every member data access requires verified email on the server before querying member records. Unverified accounts receive only an auth/dashboard shell and minimal verification state, never member data in HTML, APIs or client caches. Account existence, lock, ban and scheduled deletion are checked by `getCurrentUser()`.
- Pre-auth credential, token and member-number/email matching lookups are restricted to `src/server/auth/`. They establish identity and do not expose gym records; the member-read ownership wrapper remains mandatory for ordinary member data access.
- Private reads live in `src/server/private/`. Every export takes the member ID as its first argument. Why: it is hard to write a private read that forgets the member.
- Every function there runs through one wrapper. After the query, the wrapper checks that every returned row belongs to the session member (FR-30). Why: it catches a forgotten WHERE clause at run time.
- If one row does not belong, the wrapper returns nothing, writes a `PrivateAccessLog` row with `violation = true`, and the screen shows the error state. The owner review page shows every violation. Why: a leak must be visible, not silent.
- Every private query writes a `PrivateAccessLog` row. Why: the owner can see who read what.

## What never leaves the database layer

- Private data is never embedded, never written to the vector index, never put in a model prompt and never put in a shared server cache (PRD 7.2, FR-24). This covers attendance, payments, ledger entries, balances, expiry dates, phone numbers, member names, member numbers, question logs and access logs. Why: meaning search over private rows can surface one member's data for another member's question.
- The home screen status payload may be cached on the member's own device only (PRD 8.4, FR-10). Answers are never cached anywhere. Why: the home screen must open fast, and a stale answer about a price is the failure the product exists to prevent.
- The member name list the rules layer loads from the database never goes into a prompt. Why: names are private.
- Application code renders every number in a private answer from a template. The language model never sees a private row (FR-25). Why: a model can invent numbers. Code cannot.
- Never add meaning search over private records. If a task asks for it, the answer is no (PRD 9.3). Why: no filter is careful enough. One forgotten WHERE clause exposes four hundred people.
- Write question text only to `QuestionLog`. Log nothing else from a question. ASSUMPTION: derived from the retention rule in FR-83. Why: retention can only clear text that sits in one place.

## Who sees what

- Staff never see a member's balance or payment history. They see attendance, effective tier and expiry (FR-65). Why: the owner reviews what staff enter, so the two roles check each other.
- The owner review pages show question text (FR-73, FR-83). Show no member name or member number beside it. ASSUMPTION: FR-73 lists the question text and names no member. Ask before linking the two. Why: a question can reveal private details, and the owner needs the wording, not the person.
- Staff and owner screens use their own routes, login and cookie. See `.agent/rules/identity-and-sessions.md`.

## Notice and consent

- The privacy notice is presented at account sign-up; acceptance is required before creation and `User.privacyAcceptedAt` is recorded with the account (FR-1, FR-81). PIN and desk activation consent steps are retired. Exact updated consent/legal wording still needs approval; do not rewrite fixed copy files.
- The notice says what is stored, who sees it, how long it is kept, that her typed questions are processed by Google's AI service, and how to ask for a copy or deletion. Why: the notice must match what the app does.
- Account soft deletion and account-only purge after a thirty-day configured grace period are approved; the request UI/endpoint and restoration policy still need decisions. A data export screen is not approved. See `account-deletion.md`.
- The gym is the data controller and the developer is the processor. ASSUMPTION: under the Nigeria Data Protection Act. A lawyer confirms before launch (FR-82, Q-6). Put no legal claim in the app beyond the PRD wording. Why: a wrong legal claim is worse than none.

## AI data

- Only the question text goes to Gemini (FR-85). Why: it is the least the answer needs.
- Test questions never hold real member details. Why: the paid tier logs prompts for a limited period.

## Retention

The existing gym-record periods remain assumptions for accountant/legal confirmation (FR-83, Q-6). The new auth lifecycle periods below are approved decisions, not replacements for gym retention.

| Data | Kept |
|------|------|
| Question text and answer text in `QuestionLog` | 180 days, then the nightly job clears the text and keeps the metadata |
| Attendance and access logs | 24 months |
| Payment records and receipts | 7 years |
| Member identity records | While active, and 24 months after cancellation |
| `User` login account | While retained as an account; hard delete after scheduled deletion plus `ACCOUNT_DELETION_GRACE_DAYS` (approved thirty days) |
| `Session` token hashes | Thirty-day validity maximum; revoke on logout/reset/deletion and remove at revocation/expiry or account purge |
| `EmailVerificationCode` hashes | At most ten minutes of validity, or until use/replacement/five wrong attempts; remove the challenge when no longer needed and at account purge |
| `PasswordResetToken` hashes | One-hour validity, until use/expiry or account purge |
| `OAuthIdentity` links | Until provider unlink or account purge |
| `MemberSignupAttempt` counters | One-hour lock/attempt window keyed by submitted member number; cleared/reset when expired |

The nightly job clears question text. See `.agent/rules/jobs.md`.

Account hard deletion removes only the login, sessions, verification/reset tokens and Google links. It preserves `Member`, attendance/access records, payment attempts, payments, receipts and the ledger under their own retention periods. The daily purge is implemented behind a protected route first and scheduled after hosting is decided.

## Authentication email

Welcome email goes to every account immediately after creation; verification, recovery and account-lock email use nodemailer and Next.js `after()` only. Lock alerts go to the stored account email, not an untrusted refused sign-up address. Never log passwords, codes, tokens or full email bodies. Email addresses and credential data never enter retrieval, model prompts or a shared cache. See `email.md` for SMTP variables and the email-only copied-color exception.

## Breached-password lookup and abuse counters

- After the one shared Zod schema trims password ends, sign-up/reset checks use the Pwned Passwords range API with k-anonymity. Only the first five characters of a locally computed SHA-1 digest leave the server, with `Add-Padding: true`. Never send the password, full hash, suffix, email, phone, member number or account identifier; compare suffixes locally.
- Do not persist or log the password, its range digest/prefix/suffix, range response or full email body. SHA-1 here is a transient lookup protocol, not the stored password hash; passwords remain argon2id hashes.
- The lookup has a two-second timeout. On failure/timeout, permit an otherwise valid password and log only a generic warning with no password information. A breach match refuses the password; its message and any notice update need copy approval. No breach lookup occurs at sign-in.
- Per-IP failed-attempt counters stay in memory behind one helper for the twenty-per-fifteen-minute policy; expire counters with their limiting window and do not turn them into permanent IP logs. In-memory state is per process, not a cross-instance global limit.
- Account locks use `User.failedLogins` and `lockedUntil` in the database (five wrong passwords, one hour). They follow the existing account deletion lifecycle and are not new gym membership status fields. Sign-up match attempts use the existing `MemberSignupAttempt` row keyed by gym/member number with the same limit. A refused sign-up creates no account and sends no lock email.
- Every form action is server-limited and all limit responses use HTTP 429, `Retry-After` and the same plain message. Neither the message nor a response payload may reveal whether an account exists. IP headers must come through one helper with a documented host trust boundary; no host/header is selected yet.

## Exit

When the gym ends the contract, the owner receives a CSV export of all data within 14 days. The developer deletes all data within 30 days of the owner confirming the export (FR-84). This is a contract step. Build no export or delete feature for it unless asked. Why: the contract, not the app, sets these terms.

## The leak test

The two member leak test seeds two members, calls every exported function in `src/server/private/` as member A, and asserts that no row of member B returns (FR-86). It needs a database. Why: it proves the wrapper and the WHERE clauses work together.

Member.email is an optional, unique gym record stored trimmed and lowercase. It follows Member retention. Sign-up reads it for matching but never writes the typed account email into it; User.email holds the account email. Member.phone is unchanged.
