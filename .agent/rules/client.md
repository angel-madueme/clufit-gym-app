---
trigger: glob
globs: "public/sw.js, src/app/**/*.ts, src/app/**/*.tsx, src/app/**/*.css"
description: "Use when changing the service worker, the home screen cache or any screen that works offline or shows cached status."
---

# Client

Load this file for the service worker and for any screen that shows cached data.

## Authentication client

- `/auth` contains hash-addressed sign-in, sign-up, reset-password, set-password and Google `complete-sign-up` views. Read the hash after mount and synchronize Back/Forward without a hydration mismatch. The retired `#verify-email` view is not supported; verification belongs to the `/home` pop-up. Reset links load `?token=` on `#set-password`, strip it after mount and use the `/auth` no-referrer policy. `/activate` is a 308 redirect to `/auth`.
- Use TanStack Query for auth server state and the one shared, action-aware Zod schema from `src/validation/auth.ts` for every form. The server always validates again. Normalize ordinary text spaces/email case, preserve name capitalization, and trim only password ends without changing internal characters. Sign-up/reset require 8 to 128 characters with at least one uppercase letter, one lowercase letter, one number and one symbol (non-letter, non-digit, non-whitespace; internal spaces allowed); sign-in only trims and rejects empty input. Opaque tokens/codes are not prose to normalize. Breach checks and rate limits run on the server; clients display the same approved limit message and respect `Retry-After`.
- Sign-up fields, in order, are full name, email, six-digit member number and password, followed by the existing consent line and Create account. Only the server decides whether the number and normalized email match an unclaimed Member. No phone field or phone normalization is used at sign-up. Optional phone collection is deferred to settings, outside this branch. Google sign-in is implemented on `feat/google-sign-in` with a member-number completion view for new Google identities. Apple waits for an Apple Developer account.
- Implemented reset flow: request a link with a generic confirmation, validate its single-use one-hour token, and save a new password without automatically signing in. The server revokes all sessions and clears account locks. Implemented sign-out revokes the current `Session` only and clears its cookie. Google identities use the existing `OAuthIdentity` model. Apple sign-in remains deferred.
- An unverified account can open the dashboard shell, with a banner opening a pop-up containing six code boxes, a one-minute countdown, resend and close. The server enforces code expiry/attempt/resend limits; closing the pop-up does not grant access.
- No member data may be rendered, hydrated or returned to queries for an unverified account. Use only minimal auth state for its shell. The server data access verification guard is mandatory even when the client hides content.
- Do not reuse cached member status for a different account or an unverified account. Clear auth/member queries and private device caches on logout, reset or account deletion; never let stale query data bypass verification/revocation. Offline cached rendering remains only for the same previously authorized, verified account, subject to existing retention and balance rules.
- Never persist form credentials, verification codes, raw session tokens or auth query state to localStorage, service-worker caches or other browser stores. Session credentials live in HttpOnly cookies only.

## What the service worker may cache

- Cache only three things: the app shell, the suggested questions and the last home status payload (PRD 8.4). Why: anything else risks showing stale or private data.
- Never cache an answer, anywhere. Why: a stale answer about a price is the failure the product exists to prevent (PRD 8.4).
- The home status payload may sit on the member's own device only (FR-10). It holds effective tier, expiry date, days trained this month and balance. Never put it in a shared cache. See `.agent/rules/privacy.md`. Why: the home screen must open fast, and nobody else may read it.
- Cache no other private data: no attendance rows, payment history or ledger entries. Why: those never leave the database layer.
- Auth lifecycle clearing is mandatory as described above. Any other cache lifetime or offline authorization behavior not specified by the PRD needs approval. A shared phone must not show a previous account's records.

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
