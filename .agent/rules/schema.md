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
8. Never store a card detail, a raw webhook body, a plain PIN or a plain code. Why: a stolen database must not expose them.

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
