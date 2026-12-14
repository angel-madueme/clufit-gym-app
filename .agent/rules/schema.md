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

- `User` is the login account; `Member` remains the gym's record. `User.memberId` and normalized `User.email` are unique. Sign-up must match the six-digit number and phone against the same existing member; it never creates a `Member`.
- `User` holds the account name, password hash, email verification time, lock/ban state, deletion scheduling time and purge due time. Membership status and tier still come only from their existing functions, not account flags.
- FR-8b additionally requires `User.failedLogins` and `User.lockedUntil` for the five-wrong-password, one-hour lock, with atomic updates. The older PRD 8.6 example still lacks `failedLogins`: this documents-only follow-up permits just two auth requirement additions, not edits to that example. Include the field in the later approved implementation schema/migration; none is written or run here. A sign-up member number with no `User` cannot use these fields yet; its counter/notification storage needs approval and must not create an unmatched account.
- The existing PRD `RateLimit` model's sign-up/IP key example is superseded for auth by FR-8b: these IP counts are in memory behind one replaceable helper, not database rows. The example is left untouched under the PRD edit restriction; other existing rate-limit uses are unaffected.
- `MemberSession` belongs to `User`, stores a unique token hash, creation/expiry/revocation times and permits multiple sessions. Member sessions expire after thirty days. Remove auth device binding, `Member.pinHash`, activation fields and `ActivationCode`; keep attendance device hints for FR-38.
- `EmailVerificationCode` holds an account-linked HMAC hash, ten-minute expiry, wrong-attempt count and resend eligibility after sixty seconds. Enforce five wrong attempts, one-time consumption and challenge replacement atomically.
- `PasswordResetToken` holds only an account-linked token hash and lifecycle timestamps. Its expiry policy needs approval before implementation. `GoogleAccount` is a future provider link, uniquely identified by provider subject; do not enable Google sign-in yet. Apple waits for an Apple Developer account and later model approval.
- Cascade deletion only from `User` to its sessions, verification/reset tokens and Google links. Never cascade from `User` to `Member`, ledger entries, payments, receipts or gym history. `ACCOUNT_DELETION_GRACE_DAYS` controls the account-only purge; approved value thirty. See `account-deletion.md`.
- Auth/credential lookups use `src/server/auth/`. Before any member data response, the data access layer requires `getCurrentUser()` and verified email; ownership checks still apply. Update the private-model list/import bans when the actual schema is implemented.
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
