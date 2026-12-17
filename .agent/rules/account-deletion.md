---
trigger: model_decision
description: "Use for account soft deletion, revocation, retention or the daily purge."
---

# Account deletion

Account deletion is not gym membership cancellation (PRD FR-5, FR-83). It must not remove the gym's member record or financial history.

## Lifecycle

1. Soft delete the login account by marking it scheduled for deletion and recording the request time and purge due time. Revoke its server sessions immediately. `getCurrentUser()` rejects it throughout the grace period.
2. Use `ACCOUNT_DELETION_GRACE_DAYS`; the approved grace period is thirty days. Do not confuse it with `Gym.graceDays` for membership expiry. Preserve the recorded due time for the request; invalid/missing configuration must fail rather than silently choosing a different period.
3. After the grace period, a daily purge hard deletes only the login account, sessions, verification/reset tokens and Google links, when present. Apple linking is deferred and has no approved data model yet.
4. Keep `Member`, attendance/access records, ledger entries, payments, attempts, receipts and other gym records under their existing PRD retention rules. Never cascade account deletion into `Member` or money tables. Account deletion does not cancel a membership or reverse a payment.

## Function and protected route

- Documented locations: `src/server/auth/purge-accounts.ts` and `src/app/api/cron/purge-accounts/route.ts` (`POST /api/cron/purge-accounts`). These names are the repository convention for this decision.
- Build the function and protected route before scheduling. Hosting is undecided; add no Vercel cron, other scheduler config or schedule assumption now.
- Authenticate the route with `Authorization: Bearer <CRON_SECRET>` using constant-time comparison before any work. Never accept or log the secret in a URL. Missing/invalid credentials change nothing.
- Restrict each purge to accounts whose recorded grace period has ended. It must be safe to run again and affect no gym records. Use a transaction for each account's credential cleanup. Log counts/outcomes, not credentials or member data.
- Database execution restrictions still apply: the agent documents/writes future code and tests but never connects to a database, runs a purge or generates/runs a migration.
- Signed-in members request soft deletion via `POST /api/auth/delete-account` by typing the trimmed, lowercase account email, which revokes all sessions, clears the session cookie and sends a confirmation email via `after()`. Restoration/cancellation during grace and re-registration policy still need approval before implementing recovery flows.

## Required implementation tests

- Soft deletion revokes sessions and blocks member access immediately.
- Before the configured due time the purge deletes nothing; after it, only account/credential rows are removed.
- Gym member and financial/attendance history survive, even if a payment webhook arrives later.
- Repeating a purge is safe; an unauthenticated request performs no work.

Typing the account email guards against accidental clicks and is not a security check. The thirty-day grace period, confirmation email and later staff cancellation option cover the risk; staff cancellation is future work, not implemented here.
