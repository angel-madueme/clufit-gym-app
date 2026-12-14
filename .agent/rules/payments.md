---
trigger: model_decision
description: "Use for any change to paying, the webhook, receipts, attempt states or the payment screens."
---

# Payments

Load this file for any change to paying, the webhook, receipts or the payment screens. The payment gateway is Flutterwave.

## Gate

PRD Q-11 is open: Flutterwave's live fee and cap, API version, webhook signature scheme and lookup by reference. Before any payment code, ask the developer whether Q-11 is answered. If not, write no code under `src/server/payments/` or `src/app/api/payments/`. Why: the signature and verify steps depend on the answers.

## Principles

- The app never holds a balance, never stores card details and never touches money. Funds settle from Flutterwave to the gym's bank account (FR-50). Why: it keeps the gym out of card handling rules.
- The webhook is the only thing that starts payment confirmation. The browser return is a hint, never proof (FR-42). Why: a member can fake a browser return. Only the gateway can confirm money.
- Flutterwave code lives in `src/server/payments/`. Nothing else calls Flutterwave. Why: one module is one place to change.
- Use test keys in development and test. Never use live keys outside production. ASSUMPTION: Flutterwave offers a free test mode (PRD 8.1). Why: a test run must never move real money.
- Variables: `FLUTTERWAVE_PUBLIC_KEY`, `FLUTTERWAVE_SECRET_KEY`, `FLUTTERWAVE_WEBHOOK_SECRET`, `PAYER_EMAIL_DOMAIN`.

## Amounts

- The app stores kobo. Flutterwave takes naira. One naira is 100 kobo. Divide by 100 going out and multiply by 100 coming in. Do it in `src/server/payments/` and nowhere else (FR-40). Why: a unit mix up charges a member 100 times too much or too little.
- A renewal amount is the current plan price for her tier. It never comes from card text (FR-39). Why: card text is free writing and can be stale.
- An arrears amount is her full outstanding balance. The button shows only when the balance is above zero and the balance launch condition is met (FR-39, FR-51). Until then, offer renewal only. Why: balances are not trusted until the desk has run clean for fourteen days.

## Starting a payment (FR-40)

1. She confirms the amount. The server validates her session/account and email verification; PIN re-entry is retired. No replacement step-up challenge is approved.
2. The client posts to `POST /api/payments/initiate` with a client generated idempotency key and the purpose.
3. The server creates a `PaymentAttempt` with status PENDING, a unique reference, the amount, and `expiryAtInitiation` set to her current expiry date.
4. The server initialises the Flutterwave payment.
5. She pays on the Flutterwave page.
6. Her screen polls the attempt for up to 90 seconds, then shows the waiting message.

- Two rapid taps with one key produce one Flutterwave transaction. Why: a double tap must not charge twice.
- Flutterwave uses the generated payer address `MEMBERNUMBER@PAYER_EMAIL_DOMAIN`, on a domain the gym owns (FR-41). ASSUMPTION: the gateway requires an email and accepts this form; verify under Q-11. Members now have account email addresses, but changing the gateway's payer-address policy is not approved by the auth decision. Receipts remain in the app.
- Account deletion never deletes a member, payment, receipt, ledger entry or pending attempt. Webhook/reconciliation processing remains independent of whether a login account exists. See `account-deletion.md`.

## The webhook (FR-42, FR-43)

1. Read the raw request body as text before any parsing. Why: the signature is computed over the exact bytes.
2. Check the signature header against the webhook secret set in the Flutterwave dashboard.
3. Call Flutterwave's verify endpoint with the transaction ID from the payload.
4. Write nothing unless the verify response shows status successful, a reference that matches a known `PaymentAttempt`, an amount equal to the attempt amount (converted from kobo to naira) and the currency NGN.
5. A bad signature or any mismatch is logged and discarded. A mismatch shows on the owner review page. The PRD gives no response code for a bad signature. Ask the developer.

Why: the signature proves the sender and the verify call proves the payment. Neither alone is enough.

ASSUMPTION: the signature scheme and verify call work as the Flutterwave v3 documentation describes. The scheme differs between API versions.

The webhook is idempotent. Flutterwave can resend an event. If the attempt is already SUCCESS, return 200 (meaning OK) and write nothing. Why: a resent event must not create a second payment.

## Attempt states (FR-44, FR-45)

- PENDING moves to SUCCESS, FAILED or ABANDONED.
- ABANDONED may still move to SUCCESS. Why: money can arrive late.
- FAILED is set only when the gateway confirms failure, and the reason is stored.
- SUCCESS never changes.
- A PENDING attempt holds access for 24 hours from the first attempt for the current expiry date. The hold applies once per expiry date. New attempts do not extend it. Why: tapping Pay again must not keep Premium alive for free.
- If the member loses network mid payment, the attempt stays PENDING.

## The nightly check (FR-47)

The nightly job takes every attempt PENDING for over 24 hours and asks Flutterwave for its real status by the attempt's reference. ASSUMPTION: Flutterwave offers lookup by reference. A paid result becomes SUCCESS through the same transaction as the webhook. A failed result becomes FAILED. No record, or still unpaid, becomes ABANDONED and shows on the owner review page. Why: a missed webhook must not leave a paid member unpaid. The job itself is described in `.agent/rules/jobs.md`.

## What a success does (FR-48)

One database transaction does all of this. Why: a half finished payment would leave the ledger and expiry out of step.
- Create a `Payment` row. Keep only these gateway fields: the transaction ID (stored as the gateway reference), reference, amount, fee if supplied, channel, paid time. Do not store the raw webhook or any card detail.
- RENEWAL: write a CHARGE ledger entry at the plan price, then a PAYMENT entry for the same amount, so the balance does not move. Extend `expiryDate` by the plan's `durationDays`, counted from the later of today and the current expiry. Write a `MembershipChange` row with source SYSTEM and the payment reference as the reason.
- ARREARS: write a PAYMENT ledger entry only. Expiry does not change.

ASSUMPTION: the extension rule. Confirm in Q-1.

Every success produces a receipt: amount, date, reference, channel, purpose. Receipts survive expiry and cancellation (FR-49).

## Desk payments

The desk records cash and transfers through the same ledger rules (FR-63). See `.agent/rules/ledger-and-membership.md`.

## Tests (webhook tests, FR-86)

- Closing the browser after the debit still produces a paid record once the webhook arrives.
- A wrong signature, wrong amount or wrong currency changes nothing.
- The same webhook twice produces one `Payment`.
- An ABANDONED attempt that later succeeds becomes SUCCESS.
- Ten Pay taps give ten attempts and one 24 hour hold.
- A renewal extends expiry and leaves the balance unchanged.
- No `Payment` row holds a card number, bank name or authorization code.
