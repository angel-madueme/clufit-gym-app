---
trigger: glob
globs: "public/sw.js, src/app/**/*.ts, src/app/**/*.tsx, src/app/**/*.css"
description: "Use when changing the service worker, the home screen cache or any screen that works offline or shows cached status."
---

# Client

Load this file for the service worker and for any screen that shows cached data.

## What the service worker may cache

- Cache only three things: the app shell, the suggested questions and the last home status payload (PRD 8.4). Why: anything else risks showing stale or private data.
- Never cache an answer, anywhere. Why: a stale answer about a price is the failure the product exists to prevent (PRD 8.4).
- The home status payload may sit on the member's own device only (FR-10). It holds effective tier, expiry date, days trained this month and balance. Never put it in a shared cache. See `.agent/rules/privacy.md`. Why: the home screen must open fast, and nobody else may read it.
- Cache no other private data: no attendance rows, payment history or ledger entries. Why: those never leave the database layer.
- If the PRD does not say when the cached status clears, such as on sign out, stop and ask. Why: a shared phone could show one member's status to another.

## The home screen

- Show cached status first. Refresh it in the background (FR-10). Why: the screen opens at once, even on a weak network.
- On network failure, show the cached values with "Last updated" and the time (FR-10). Why: the member sees how old the figures are.
- Make at most one network request when the screen opens (FR-13). ASSUMPTION: a warm open transfers under 50 KB. Why: sixteen opens a month then cost about one naira of data.
- Show the status and tier the server sends. Never compute them in the browser. Why: only `effectiveStatus` and `effectiveTier` may compute them.

## The balance

- Show the balance as "Recorded up to DATE", where DATE is the latest end of shift closeout (FR-11). Why: the balance is only as current as the desk's last closeout.
- Hide the figure when the cached balance is more than 24 hours old. Show "Open to refresh." instead (FR-11). Why: an old balance is worse than none.
- Before the balance launch condition in PRD 5.4 is met, show no balance at all (FR-11). Why: balances are not trusted until the desk has run clean.
- Tapping the balance opens the ledger. Take every string from `.agent/rules/member-copy.md`.

## Actions that need a network

- Check in and pay need a network. Say so plainly when the device is offline (PRD 8.4). Why: a silent failure at the door or at payment is worse than a clear message.
- Never queue a check in or a payment to send later. ASSUMPTION: the PRD says only that both need a network. Why: a payment must be verified by the webhook, and a check in must be recorded on the day.
