# Clufit
 
## Description
 
Clufit is a web app a gym gives to its members.
It answers questions from the gym's own approved records, shows each member her own attendance and balance, records check ins, takes payments, and hands her to a named desk officer on WhatsApp when it cannot answer.
It serves one gym in version one, and the owner and staff supply the records through separate screens.
 
## Who uses it
 
- Member. The only user of the member app. She checks in, asks questions, reads her own attendance and balance, and pays.
- Owner. Supplies records. Approves cards, maintains the member list, plan prices and suggested questions, reads the daily payment list and the weekly review, and reconciles payments each week. Has separate screens and a separate login. Never opens the member app.
- Staff (desk officers). Supply records. Draft cards, show the daily check in code, record manual check ins and cash and transfer payments, and confirm the end of shift closeout. Have separate screens and a separate login. Never open the member app. Members see them only as the named fallback.
 
## One thing the agent must do well
 
Keep each member's private records visible to that member only, and answer only from approved cards or that member's own records.
 
- The member ID comes from the server session. Ignore any member ID sent by the client.
- Private records are fetched by exact member ID. They are never embedded, never put in the vector index, never searched by meaning and never searched across members.
- Private reads live in `src/server/private/`. Every function there takes the member ID as its first argument.
- Pages and API routes use `getCurrentUser()` to validate the hashed session, account existence, lock, ban and scheduled deletion. Every member data entry point also enforces email verification in the server data access layer. An unverified account may open the dashboard shell but receives no member data.
- Credential, membership-match and token lookups are confined to `src/server/auth/`; this permits the narrowly scoped pre-authentication lookups needed to establish identity, not member data responses or cross-member searches.
- Numbers in private answers are rendered by application code. The language model never sees private rows.
- Answer shared questions only from approved cards the member's effective tier allows. Answer private questions only from that member's own records.
- Every shared answer must pass the grounding check in PRD 7.7.
- If no card answers, say so and hand off to the named officer. Never fill the gap with general knowledge.
- Report money, never rule on it. Write "Our records show AMOUNT outstanding". Never write "You owe AMOUNT". A negative balance reads "Our records show a credit of AMOUNT" (FR-26).
- Staff never see a member's balance or payment history (FR-65).
 
## Defined scope for the MVP
 
Five member features ship. Nothing else ships, except the items under "Also ships" below the list.
 
1. Ask about the gym. The member types a question. Clufit answers in at most two sentences from shared cards her tier allows, shows the card, and shows the date it was last confirmed.
2. My records. The member asks about her own attendance, balance or membership. Clufit answers from her private records.
3. Check in. The member types the four digit code from the desk whiteboard. This writes one attendance record.
4. Pay. The member pays her renewal or outstanding balance through the payment gateway. A confirmed renewal extends her membership with no staff action. She gets a receipt in the app.
5. Ask the desk. When the records hold no answer, or the question is on the never answer list, Clufit says so in one sentence, names the officer on duty and opens WhatsApp with her question typed in.
 
Also ships: email and password accounts, Google sign-in, email verification, sessions and account deletion (PRD 6.1), the home screen (PRD 6.2), receipts (FR-49), the "this is wrong" control (PRD 6.8) and the public marketing page at `/` for gym members (PRD 6.13). These are not features. Sign-up matches a six-digit member number with the trimmed, lowercase email on the same unclaimed Member record. A missing Member.email permits a claim only with ALLOW_MEMBER_CLAIM_WITHOUT_EMAIL=true outside production; the default is false. A stored email mismatch is never bypassed. All matching failures use the existing generic refusal and existing counters; sign-up never writes its typed email onto Member. One member record can have only one account. Google sign-in is implemented on `feat/google-sign-in` using the existing `OAuthIdentity` table. Apple waits for an Apple Developer account. PINs, desk activation codes and the one-device rule are retired. `/activate` redirects to `/auth` with HTTP 308.
Balance answers and arrears payments go live only after the balance launch condition in PRD 5.4. Ask how that gate is switched before building it.
Build only the staff and owner screens listed in PRD 6.9 and 6.10.
The home screen renders cached status first only for the same previously authorized, verified account, with tappable questions below it. Unverified accounts receive the dashboard shell only. Typing is optional (PRD FR-3, FR-10 and FR-12).
Until the PRD's minimum count of approved cards is reached, the app refuses all member questions at runtime (FR-20).
 
## Not in scope for the MVP
 
- Class booking and capacity.
- Push notifications, reminders and nudges. Authentication email is the exception: verification, password recovery, account-lock alerts and a welcome email immediately after account creation. No marketing messages or autonomous agents.
- Trainer chat or member to staff messaging in the app.
- Progress tracking, weight logs and body metrics.
- Referrals, streaks and leaderboards.
- Door access control.
- More than one gym.
- A native Android app.
- Account recovery or credential delivery over WhatsApp. Members sign in on multiple devices with email and password.
- Partial payments in the app.
- Tier upgrades in the app.
- Accounting.
- Training, diet and injury advice.
- Automatic or recurring billing. The owner posts charges by hand (FR-72).
- Deferred to version two: renewal reminders, attendance nudges, new card suggestions, failed payment recovery, answer quality tuning.
 
## Stack
 
- Next.js with the App Router
- TypeScript
- Prisma
- PostgreSQL
- PGVector for vector data
- Gemini API, paid tier, for AI
- Flutterwave for payments
- ESLint, with the import bans in PRD 8.3
- Argon2id for passwords; shared Zod validation; TanStack Query for auth server state; nodemailer only for email, dispatched through Next.js `after()`.
- Ships as a web app with a service worker cache (PRD 8.4). A native Android app is out of scope.
 
Before any payment code, ask the developer whether PRD Q-11 is answered. If not, write no code under `src/server/payments/` or `src/app/api/payments/`.
 
Hosting is not decided (PRD Q-3). Add no host specific code or config without asking.
 
## Folder map
 
Paths from PRD section 8.8. Use these paths. If one blocks the work, stop and ask. Do not move any.
 
- `docs/clufit-prd.md`. The PRD.
- `AGENTS.md`. This file, at the repository root.
- `prisma/schema.prisma` and `prisma/migrations/`.
- `src/app/`. Pages and route handlers. Marketing at `/`, auth views on `/auth`, dashboard at `/home`, and a 308 redirect from `/activate` to `/auth`. Staff screens under `/staff`. Owner screens under `/owner`.
- `src/instrumentation.ts`. Validates the development-only member claim switch at server startup.
- `src/proxy.ts`. Cookie-presence routing only; missing member cookie redirects to `/auth#sign-in`. Staff and owner cookies remain separate. The proxy is never proof of authentication or authorization.
- `src/server/`. The only place allowed to import the database client.
- `src/server/db/client.ts`. The database client.
- `src/server/auth/session.ts`. Reads and hashes the session token for server validation; the proxy may check cookie presence only.
- `src/server/auth/get-current-user.ts`. `getCurrentUser()` validates sessions and account state. Member data access also requires a verified email.
- `src/validation/auth.ts`. The one shared, action-aware Zod schema and normalization for every form on client and server; the server always validates again.
- `src/server/email/`. The nodemailer boundary, email templates and a small copied-color theme checked against `tokens.css` by a test.
- `src/server/auth/purge-accounts.ts`. Account-only deletion after the configured grace period.
- `src/app/api/cron/purge-accounts/route.ts`. Protected daily purge entry point; scheduling waits for the hosting decision.
- `src/server/private/`. Private record reads. Runs through one wrapper that checks every returned row belongs to the session member.
- `src/server/retrieval/search.ts`. Shared card search.
- `src/server/retrieval/index-card.ts`. Writes card chunks with bound raw queries only. Never call `cardChunk.create` or `cardChunk.update`.
- `src/server/router/rules.ts`. The never answer rules layer. Runs before any model call.
- `src/server/ai/client.ts`. The one module that holds the AI model settings.
- `src/server/payments/`. Flutterwave calls, amount conversion, webhook verification.
- `tests/`. The four tests named in PRD FR-86.
- `src/styles/tokens.css`. The design system as CSS variables. The only source for colors, spacing, sizes, type and shadows.
- `.agent/rules/`. The rules files listed below.
- `.agent/skills/`. Skills for repeated tasks.
 
Routes: `POST /api/ask`, `POST /api/checkin`, `POST /api/payments/initiate`, the Flutterwave webhook at `src/app/api/payments/webhook/route.ts`, and the nightly job at `src/app/api/cron/nightly/route.ts`.
The nightly maintenance duties remain in PRD 8.1. A daily account purge is also approved. Build its function and protected route first; configure its schedule only after hosting is decided. No other scheduled work is approved. Email sent through `after()` is request-triggered work, not another scheduled job.
 
An ESLint rule fails the build if any file under `src/server/retrieval/` imports `src/server/private/` or names a private model (PRD 8.3 and 9.3). Write that rule.
 
## How to work in this codebase
 
- One change means one PRD requirement ID, such as FR-30, per response.
- Ask before adding any package.
- Stop and ask when the PRD does not state a behavior, data rule, route or package.
- Follow any PRD line marked ASSUMPTION. List each one you rely on in your assumptions.
- List your assumptions at the end of every response.
 
Database rules:
- Never connect to, query or change any database, in any environment. Never read secret values from `.env`.
- Write schema changes and tests. Do not run any `prisma migrate`, `db push`, `db pull`, `db seed` or `studio` command.
- Give the developer the schema change and let him generate and run the migration.
- Write seed scripts for fake data only. The developer runs them.
- Raw queries in `src/server/retrieval/` are written by you and run only by the developer.
- Do not run the four tests in FR-86. They need a database. The developer runs them and reports the result.
- The four tests in FR-86 must pass before any build ships.
 
Money and data rules (detail in `.agent/rules/payments.md` and `.agent/rules/ledger-and-membership.md`):
- Never write code that edits or deletes a ledger entry, payment or receipt. Fix a mistake with a visible offsetting ADJUSTMENT entry (FR-74).
- Only the Flutterwave webhook, after the server verifies the payment with Flutterwave, marks a payment successful. The browser return is a hint only (FR-42).
- Store no card details and no raw webhook body (FR-48, FR-50).
- Every staff or owner write creates an `AuditLog` row (FR-75).
- Only `effectiveStatus` and `effectiveTier` compute status and tier (FR-77, FR-78). No other code computes them.
 
## Where the detailed rules live
 
The PRD is the file `docs/clufit-prd.md`. The rules files sit in `.agent/rules/`. Open the ones for your task before you write code. Skills sit in `.agent/skills/`. Use `build-screen-from-requirement-block` when you build, change or fix a screen. Do not create other context files, or add other skills, without asking. `src/server/router/rules.ts` is application code and is allowed.
 
Every project: `security-and-secrets.md`, `database-safety.md`, `code-conventions.md`, `testing.md`, `git.md`, `commands.md`, `continuous-integration.md`.
Clufit only: `privacy.md`, `ai-pipeline.md`, `retrieval-and-vectors.md`, `payments.md`, `ledger-and-membership.md`, `check-in.md`, `identity-and-sessions.md`, `email.md`, `account-deletion.md`, `member-copy.md`, `jobs.md`, `schema.md`, `client.md`, `design-tokens.md`.
When a rules file and the PRD disagree, stop and ask.
 
| Topic | Where in the PRD |
|-------|------------------|
| Requirements and acceptance criteria | Section 6, FR-1 to FR-86, including FR-38b |
| AI prompts, rules layer patterns, model names | Section 7 |
| Search threshold | Section 9.7 |
| Architecture, enforcement table, env file, database schema | Section 8 |
| Vector design, vector schema, search query | Sections 9 and 10 |
| Prices and running costs | Section 11 |
| Success metrics | Section 12 |
| Risks | Section 13 |
| Blocking gates and open questions | Section 14 |
| Every assumption | Appendix A |
| What changed from version 2 | Appendix B |
| What changed in version 3.1 | Appendix C |
 
## Definitions
 
- Tier. Basic or Premium. Stored on the member record.
- Effective tier. The stored tier while the member is active or in grace. Basic once expired or cancelled. It is the only input to the tier filter.
- Grace. The period after expiry during which nothing changes. Its length is in PRD FR-79.
- Status. Never stored. Computed only by `effectiveStatus` from expiry date, grace days, cancelled date and the pending payment hold.
- Shared record (card). A short typed record, the same for everyone, gated by tier. Staff draft it and the owner approves it. It carries a tier, a last confirmed date and an author. It may be searched by meaning.
- Private record. A record that belongs to one member: attendance, tier, expiry date, payment history, balance.
- Private model. A database model that holds a private record. PRD 9.3 lists them.
- Chunk. A piece of an approved card version, stored with its embedding. Only chunks are embedded.
- Embedding. A list of numbers that makes similar meanings sit close together.
- Balance. The sum of one member's ledger entries. Never stored. Positive means she owes.
- Rules layer. A deterministic check that runs before any model call and refuses never answer topics.
- Router. A model call that classifies a typed question into an intent. A tapped suggested question skips it.
- Never answer list. Anything about another member. Anything medical. Whether the door will open right now. Refunds, waivers, discounts and cancellation decisions. Staff conduct and complaints about staff.
- Handoff. Opening WhatsApp to the named officer on duty with the member's question typed in.
- Check in code. The four digit code written on the desk whiteboard each day.
- Account (`User`). The email and password login linked uniquely to one gym `Member` record. Deleting it does not delete that record or its payment history.
- Email verification code. Six digits generated with `crypto.randomInt`, stored only as an HMAC hash with `OTP_PEPPER`; valid for ten minutes, resend after sixty seconds, at most five wrong attempts.
- Member session. A random opaque token in an HttpOnly, Secure, SameSite=Lax cookie; only its hash is stored in the database. It lasts thirty days; every sign-in issues a fresh token and multiple devices are allowed.
- Scheduled account deletion. Immediate server access refusal and session revocation, followed by account-only hard deletion after `ACCOUNT_DELETION_GRACE_DAYS` (thirty days). This is separate from membership cancellation and membership grace.
- Closeout. The desk's end of shift confirmation that all cash and transfers are entered.
- Gate. A condition that must be met before launch. PRD 5.4 lists gates one to four. PRD 14.1 lists blocking gates A to D.
- Two member leak test. Seeds two members, calls every function in `src/server/private/` as member A, and asserts no row of member B returns.
- Sunday test. The questions "what time is the Sunday class" and "how long is the grace period" must reach retrieval.
- Webhook tests. The acceptance criteria under FR-48.
- Tier filter test. A Basic session never receives a PREMIUM chunk.
- Version one and version two. Version one collects data and sends authentication email only. Version two builds reminders and agents on that data.

Optional phone collection is deferred to settings and is not part of member email sign-up. The existing gym Member.phone is unchanged.
