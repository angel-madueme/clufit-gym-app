---
trigger: model_decision
description: "Use for nightly maintenance, daily account purging or scheduling."
---

# Jobs

## Approved daily work (PRD 8.1)

- Existing nightly maintenance remains at `src/app/api/cron/nightly/route.ts`, with the four duties below. Its intended time is 03:00 in `GYM_TIMEZONE` (Africa/Lagos, 02:00 UTC).
- A daily account purge is also approved by FR-5. Build `src/server/auth/purge-accounts.ts` and protected `POST /api/cron/purge-accounts` at `src/app/api/cron/purge-accounts/route.ts` first. Schedule it only after hosting is decided (Q-3); no provider, purge time or host-specific configuration is approved now.
- This replaces the former one-job-only restriction. No other scheduled work is approved. The daily check in code remains on demand (FR-31), and membership status is computed at read time (FR-77).
- Email dispatched with Next.js `after()` is request-triggered background work, not a scheduled job or a durable queue. See `email.md`.

## Route protection

- Both maintenance and purge routes check the `CRON_SECRET` header before work. Missing/wrong credentials do nothing and return 401 (existing maintenance status-code assumption).
- Never accept a cron secret in a query string or log it. URLs and logs must not expose credentials.

## Nightly maintenance duties

1. Verify stale payments. Settle attempts PENDING for over twenty-four hours through the existing payment confirmation transaction (FR-47); see `payments.md`. Q-11 remains open.
2. Clear `QuestionLog.questionText` and `answerText` after 180 days, retaining metadata (FR-83).
3. Flag cards past their review interval for the owner's lists (FR-19, FR-67).
4. Compute review-page counts (FR-73).

## Daily account purge

- Follow `account-deletion.md`. Soft deletion already revoked sessions and blocked `getCurrentUser()`; the purge is not the access control.
- Only hard delete accounts whose recorded grace period has ended, using `ACCOUNT_DELETION_GRACE_DAYS` (approved thirty days).
- Delete only login accounts, sessions, verification/reset tokens and Google links. Keep the gym's member record, attendance/access records, ledger, payments, attempts and receipts under existing retention rules. Never cascade from the account into gym records.

## Execution rules

- Duties must be safe to retry. One maintenance duty failing must not block the others; log counts and outcomes only, never member data, codes, tokens or email bodies.
- Never write a ledger change except through the payment success transaction. Account purge must never write to or delete ledger/payment rows.
- If host limits prevent completion, tell the developer before adding/splitting schedules. Hosting remains undecided.
- The agent must not run a job or connect to a database. Implementation tests that need a database are run by the developer under `database-safety.md`.
