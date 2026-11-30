---
trigger: always_on
description: "Use before any change to the schema, a migration, a seed, a query or a test that uses data. The agent never connects to a database."
---

# Database safety

Load this file before any change to the schema, a migration, a seed, a query or a test that uses data.

## What you never do

- Never connect to a database. This covers development, test and production. Why: the database holds real members' records, and an agent cannot undo a bad write.
- Never run `prisma migrate` (dev, deploy, reset or resolve), `prisma db push`, `prisma db pull`, `prisma db seed` or `prisma studio`. Never run a SQL client or any script that opens a database connection. Why: each of these connects, and several change data.
- Never point a test or script at a real database. A test uses only the test database URL the developer names to you. If none is named, write the test and stop. Why: a test that writes to real data corrupts it.
- Never write a destructive statement without a written plan in your response and the developer's yes. Destructive means: DROP, TRUNCATE, DELETE or UPDATE with no WHERE, a column drop, or a type change that can lose data. The plan states how to undo it. Why: these cannot be taken back.
- Never edit a migration that has been applied. Write a new one. Why: edited history makes databases disagree.
- Never fix a database error by resetting the database. Stop and ask. Why: a reset deletes data.

## What you do

- Write schema changes in the schema file. Why: that file is the single source of truth.
- Write tests, seed scripts for fake data, and the code for raw queries.
- Bind every parameter in a raw query. Never join strings into SQL. Why: joined strings allow SQL injection.
- Make seed data obviously fake, such as "Test Member 1" and the phone number 0800 000 0001. Never copy real data. Why: seed data ends up in logs and screenshots.

## Handing work to the developer

After any schema change, tell the developer in plain words:
1. What changed and why.
2. The command to run, named exactly.
3. What to paste back to you when it finishes.

Why: the developer runs migrations, seeds and any test that needs a database, so the handoff must be complete enough to act on. Wait for the result before you build on it.

For the rules on shaping the schema, see `.agent/rules/schema.md`.
