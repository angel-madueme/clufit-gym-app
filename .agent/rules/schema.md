---
trigger: glob
globs: "prisma/**"
description: "Use before any change to prisma/schema.prisma or a migration: schema rules, the vector column, connections and time."
---

# Schema

Load this file before any change to `prisma/schema.prisma` or a migration.

The schema file is the source of truth for the models. This file holds the rules for changing it.

## Rules

1. Money is stored as whole kobo in an integer column. Never use a decimal or a float. Why: floats round, and money must not.
2. Derived values are never columns. Do not add a stored balance, status or effective tier. See `.agent/rules/ledger-and-membership.md`. Why: a stored copy can disagree with its source.
3. Keep every gym ID field in the schema. Give a new gym level table a gym ID too. ASSUMPTION: the PRD only says the schema keeps a gym ID so more than one gym stays possible (PRD 5.2). Why: removing it later means a painful migration.
4. Primary keys are `text` cuid values. Timestamps use Prisma's default `DateTime` and always hold UTC. Why: it matches the existing schema, and the app converts to the gym's time zone only when it shows a time.
5. Use enums for fixed sets. Do not store a free text status. Why: a typo in free text becomes a bad state.
6. A new private model goes into the list in `.agent/rules/privacy.md` and into the ESLint ban for retrieval code, in the same change (PRD 9.3). Why: a private model missing from the ban can leak.
7. A new table holding personal data gets a retention rule in `.agent/rules/privacy.md`, or a stated reason for none. Why: nothing personal is kept without a limit.
8. Never store card details, raw webhook bodies, passwords, plain verification codes or session/reset tokens. Use argon2id for passwords and hash-only token storage. PIN and desk activation fields are retired.

## Authentication model (PRD 8.6)

- `User` is the login account; `Member` remains the gym's record. `User.memberId` and normalized `User.email` are unique. Sign-up matches the six-digit number and normalized email against the same existing member; it never creates a `Member` or writes the typed email into it.
- `User` holds the account name, password hash, email verification time, lock/ban state, deletion scheduling time and purge due time. Membership status and tier still come only from their existing functions, not account flags.
- `User.failedLogins` and `User.lockedUntil` enforce the five-wrong-password, one-hour lock with atomic updates. The existing `MemberSignupAttempt` row counts pre-account matching refusals by gym/member number; it never creates an unmatched account or sends a lock email.
- The existing PRD `RateLimit` model's sign-up/IP key example is superseded for auth by FR-8b: these IP counts are in memory behind one replaceable helper, not database rows. Other existing rate-limit uses are unaffected.
- `Session` belongs to `User`, stores a unique token hash, creation/expiry/revocation times and permits multiple sessions. Member sessions expire after thirty days. Remove auth device binding, `Member.pinHash`, activation fields and `ActivationCode`; keep attendance device hints for FR-38.
- `EmailVerificationCode` holds an account-linked HMAC hash, ten-minute expiry, wrong-attempt count and resend eligibility after sixty seconds. Enforce five wrong attempts, one-time consumption and challenge replacement atomically.
- `PasswordResetToken` holds only an account-linked token hash and lifecycle timestamps. Its implemented single-use expiry is one hour. Google sign-in is implemented on `feat/google-sign-in` using the existing `OAuthIdentity` table, uniquely identified by provider subject. No schema change is needed for Google. Apple waits for an Apple Developer account and remains deferred.
- Cascade deletion only from `User` to its sessions, verification/reset tokens and Google links. Never cascade from `User` to `Member`, ledger entries, payments, receipts or gym history. `ACCOUNT_DELETION_GRACE_DAYS` controls the account-only purge; approved value thirty. See `account-deletion.md`.
- Auth/credential lookups use `src/server/auth/`. Before any member data response, the data access layer requires `getCurrentUser()` and verified email; ownership checks still apply. Keep the private-model list and import bans aligned whenever models change.
- Staff/owner account separation and twelve-hour sessions remain; their password hashes also use argon2id.

## The vector column

- `CardChunk.embedding` is declared `Unsupported("vector(768)")?`. Prisma creates it. The generated client cannot read or write it. Why: Prisma has no native vector type.
- The extra migration in PRD 10.1 adds the extension, the CHECK that an embedding is present, and the ledger sign checks (a PAYMENT entry is negative, and a CHARGE or OPENING_BALANCE entry is zero or positive). Why: Prisma cannot express them.
- `CardChunk` holds only: id, card version ID, chunk index, content, category, minimum tier, embedding, created time (PRD 10.2).
- For a change of embedding size, follow `.agent/rules/retrieval-and-vectors.md`.

## Connections

- `DATABASE_URL` is the pooled endpoint for the running app.
- `DIRECT_URL` is the direct endpoint, used only by Prisma Migrate.

Why: the pooled endpoint suits many short requests. Migrations need a direct connection.

## Time

The gym's time zone is set by `GYM_TIMEZONE`. Store times in UTC and show them in the gym's zone. The business day starts at 04:00. See `.agent/rules/check-in.md`. Why: a business day that runs past midnight needs one clear clock.

## Who runs migrations

You write the schema change. The developer generates and runs the migration. See `.agent/rules/database-safety.md`.

## Review checklist

Before you hand over a schema change, state your answer to each:
- Is any new model private?
- Is any new column derived from other data?
- Is any amount in kobo?
- Does any new table hold personal data, and what is its retention?
- Does the migration need a CHECK that Prisma cannot express?

- Member.email is optional and unique, stored trimmed and lowercase by every member writer. Member.phone is unchanged. Members without an email are claimable only under the development switch in security-and-secrets.md. Optional phone collection in settings is deferred, outside this branch.
