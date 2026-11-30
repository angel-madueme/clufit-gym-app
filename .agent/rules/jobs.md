---
trigger: model_decision
description: "Use for any change to the nightly job or any scheduled work."
---

# Jobs

Load this file for any change to the nightly job or any scheduled work.

## One job only

- Version one has exactly one scheduled job (PRD 8.1). Add no other job. Why: the daily check in code is created on demand (FR-31) and status is computed at read time (FR-77), so nothing else needs a schedule. Each extra job is another failure point.
- The route is `src/app/api/cron/nightly/route.ts`.
- The route checks the `CRON_SECRET` header first. A missing or wrong header returns 401 (meaning the caller is not allowed) and does nothing. ASSUMPTION: the PRD names no status code. Why: the route is a public URL, and anyone could trigger it.
- Read `CRON_SECRET` from the request header only. Never accept it in a query string and never log it. ASSUMPTION: the PRD names a header and says nothing about query strings. Why: URLs end up in logs and browser history.
- The job runs at 03:00 in the gym's time zone (`GYM_TIMEZONE`, Africa/Lagos). That is 02:00 UTC. ASSUMPTION: Vercel Cron schedules in UTC, and Hobby timing can drift within the hour. Hosting is not decided (PRD Q-3), so add no host specific config without asking. Why: a schedule in the wrong zone runs at the wrong hour.

## The four duties

1. Verify stale payments. Take every `PaymentAttempt` that has been PENDING for over 24 hours and settle it as set out in `.agent/rules/payments.md` (FR-47). Why: a missed webhook must not leave a paid member unpaid.
2. Clear old question text. Clear `questionText` and `answerText` on `QuestionLog` rows older than 180 days. Keep the metadata (FR-83). Retention rules are in `.agent/rules/privacy.md`. Why: it limits how long personal text is held.
3. Flag cards past their review interval. They appear on the owner's lists: "needs reconfirming" after one interval and "overdue and hidden" after two (FR-19, FR-67). Why: stale cards must not be served as current.
4. Compute the review page counts for the weekly review (FR-73). Why: the owner reads them once a week.

## Rules for the job

- Each duty must be safe to run twice. A second run changes nothing. ASSUMPTION: the PRD does not state this. Why: a retry after a timeout must not double anything.
- One duty failing must not stop the others. Log each outcome by name. Why: a stuck payment check should not block the data clearing.
- If a duty may run longer than the host allows, tell the developer instead of splitting it into a new job. The limit is unknown until Q-3 is settled. Why: a second job breaks the one job rule.
- Never write to the ledger from the job except through the payment success transaction in `.agent/rules/payments.md`. Why: that transaction keeps the ledger consistent.
- Log counts and outcomes only. Never log member data. Why: logs are widely readable.
