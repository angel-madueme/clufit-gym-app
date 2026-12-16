---
trigger: model_decision
description: "Use when adding a rule, a check or a test, or when changing the pipeline: the pipeline order and which rules are enforced by checks."
---

# Continuous integration

Continuous integration means a server runs the project's checks automatically on every push. A failed check blocks the merge.

Load this file when you add a rule, a check or a test. Every rule in `AGENTS.md` needs a check here, or an honest note that none exists. Why: a rule that nothing enforces fades within weeks.

## Pipeline

ASSUMPTION: GitHub Actions. The PRD names no pipeline tool.

On every push and pull request, in this order:
1. Install from the lockfile.
2. Lint.
3. Type check.
4. Tests.
5. Build.

- A failure at any step blocks the merge. The developer turns on the GitHub setting that requires checks to pass before merge. Why: a check that can be ignored does not protect anything.
- Never loosen a check, skip a step or add a bypass flag (such as `--no-verify`) without the developer's yes. Why: it removes the protection.
- The pipeline uses fake keys and a test database only, never production values. Secrets sit in the CI secret store. Why: a pipeline log is widely visible.

The build script runs lint before Next.js compilation, so the import restrictions also block `npm run build`. Standalone `next build` does not run ESLint.

## Checks that enforce Clufit rules

| Rule | Check and what it looks for | Status |
|------|-----------------------------|--------|
| Only code under `src/server/` imports the Prisma client | ESLint `no-restricted-imports` on `@prisma/client`, `@/server/db/client*`, and `**/server/db/client*` outside `src/server/` (PRD 8.3). ASSUMPTION: these module patterns | Implemented in `eslint.config.mjs`; checked by `tests/lint-boundaries.test.ts` |
| Retrieval code cannot reach private data | ESLint ban on any import of `src/server/private/` (`@/server/private*` or relative) and any private model name inside `src/server/retrieval/`. The names are in `.agent/rules/privacy.md` (PRD 8.3, 9.3) | Implemented in `eslint.config.mjs`; checked by `tests/lint-boundaries.test.ts` |
| No `cardChunk.create` or `cardChunk.update` | ESLint ban on those two calls. A database CHECK constraint also blocks them (PRD 8.3, 10.1) | Pending setup (add to `eslint.config.mjs` before `src/server/retrieval/`) |
| One member never sees another member's rows | Two member leak test: seed two members, call every exported function in `src/server/private/` as member A, assert no row of member B returns (FR-86) | Automatic once a test database exists |
| Words like Sunday and Grace do not trigger refusals | Sunday test: seed members named Sunday and Grace. "what time is the Sunday class" and "how long is the grace period" must reach retrieval (FR-86) | Automatic once a test database exists |
| A payment is confirmed only by a verified webhook | Webhook tests: the acceptance criteria under FR-48 (FR-86). See `.agent/rules/payments.md` | Automatic once a test database exists |
| A Basic member never receives a Premium chunk | Tier filter test (FR-86) | Automatic once a test database exists |
| Types and build are sound | `npm run lint`, `npm run typecheck`, `npm run test`, and `npm run build` (`package.json` scripts) | Automatic (local scripts ready; GitHub workflow pending setup) |
| The agent never touches a database | Nothing checks this. It rests on `.agent/rules/database-safety.md` and developer review | Honor system |
| Fixed member wording is never changed | Nothing checks this today. See `.agent/rules/member-copy.md` | Honor system |
| Status and tier come from `effectiveStatus` and `effectiveTier` only | Nothing checks this today | Honor system |
| Ledger entries and payments are never edited or deleted | Database CHECK constraints cover signs only. Nothing bans update or delete calls | Honor system |

Why the Honor system rows are listed: the developer should know which rules rest on trust and review.

Proposed additions. Do not build them until the developer agrees. ASSUMPTION: these are suggestions, not PRD requirements.
- An ESLint ban on update and delete calls for ledger entries and payments.
- A test that compares each fixed member string with `.agent/rules/member-copy.md`.

## Test database

The four tests in FR-86 need a database. The PRD does not say where they run. Until the developer sets up a throwaway test database with the vector extension for the pipeline, the developer runs them locally and pastes the result back. The agent never runs them. Why: running them means connecting to a database.
