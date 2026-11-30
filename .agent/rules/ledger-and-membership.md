---
trigger: model_decision
description: "Use for any change to balances, desk payments, closeout, status, tier, grace, plans or membership screens."
---

# Ledger and membership

Load this file for any change to balances, desk payments, status, tier, grace, plans or membership screens. Check in has its own file: `.agent/rules/check-in.md`.

## The ledger (FR-27, FR-74)

- The balance is never stored. It is the sum of the member's ledger entries, computed in the database: `SUM(amountKobo)` for her member ID. One function holds this formula and every balance display calls it. ASSUMPTION: the function lives in `src/server/private/`, since a balance is a private read. Why: a stored copy drifts out of date, and two formulas give two answers.
- Positive means she owes. Charges and opening balances are positive. Payments are negative. Adjustments may be either. Entry types: CHARGE, PAYMENT, ADJUSTMENT, OPENING_BALANCE. Why: one sign convention makes the sum meaningful.
- A balance answer lists every entry with date, amount, channel and who recorded it. Why: the member can see what the total is made of.
- Ledger entries and payments are never edited or deleted, by anyone, including the owner. Fix a mistake with an offsetting ADJUSTMENT that stays visible (FR-74). Why: a visible trail is the control point against error and fraud.
- The opening balance is written once, when the member is created. A later correction is an ADJUSTMENT (FR-68). Why: it keeps the starting point fixed.
- The owner posts arrears and other charges by hand, with a period label. Membership renewals are never posted this way. Automatic billing is version two (FR-72). When the owner changes a tier, the owner posts any price difference as a charge (PRD 5.2). Why: tier upgrades in the app are out of scope.

## Desk payments (FR-63)

- Staff enter amount, channel (CASH or TRANSFER) and purpose (RENEWAL, ARREARS or OTHER). Why: the desk is where cash arrives.
- The date is the server's today. The desk cannot choose it. Only the owner may enter a payment with an earlier date, and the entry is marked (FR-71). Why: backdating is a fraud route.
- The system creates the `Payment` and the ledger entries. A RENEWAL follows the same rules as an app renewal, with the plan price as the charge. See `.agent/rules/payments.md`.
- The screen shows only "Recorded AMOUNT for NAME." The desk sees no balance and no history. See `.agent/rules/privacy.md`.

## Closeout and reconciliation

- At the end of each shift, the officer confirms that all cash and transfers are entered. This writes one `LedgerCloseout` row for the business day with the staff ID (FR-64). Why: it tells the app how far the ledger can be trusted.
- Every balance answer ends with "Payments recorded here up to DATE." DATE is the latest closeout date. If the latest closeout is more than two days old, the answer adds the desk warning. Both lines are fixed (FR-28). The texts are in `.agent/rules/member-copy.md`.
- Once a week the owner counts cash, checks transfers against the list and taps "Week reconciled." This writes an `AuditLog` row (FR-71). Why: it catches missing and wrong entries.
- Balance answers and arrears payments go live only after the balance launch condition: fourteen consecutive business days with a closeout on every day, and a weekly reconciliation signed for the last two weeks (PRD 5.4). Until then, show attendance and membership only, offer renewal only, and show no balance on the home screen. The PRD defines no switch for this. Ask the developer to define it before you build balance answers. Why: a wrong balance shown to a member starts a dispute.

## Status and tier (FR-77, FR-78)

- Status is never stored. One function, `effectiveStatus(member, gym, now)`, computes ACTIVE, GRACE, EXPIRED or CANCELLED from `expiryDate`, `Gym.graceDays`, `cancelledAt` and the pending hold. No job moves members between states. Why: a stored status can disagree with the dates.
- `effectiveTier(member, gym, now)` returns her stored tier while ACTIVE or GRACE, and BASIC once EXPIRED or CANCELLED. Only the effective tier reaches retrieval. Why: an expired Premium member must stop seeing Premium cards.
- No other code computes status or tier. Why: two computations give two answers.
- Grace is three days. During grace nothing changes. ASSUMPTION: three days, confirmed with the owner at gate three (FR-79).
- A pending payment never counts as expiry (FR-80). The hold is described in `.agent/rules/payments.md`.

| What | Basic | Premium | Expired or cancelled |
|------|-------|---------|----------------------|
| Timetable, prices, rules and access hours, guest policy, pause and cancellation terms | Yes | Yes | Yes |
| Written training plans, trainer guidance | No | Yes | No |
| Own attendance history, payment history and receipts | Yes | Yes | Yes |
| Check in | Yes | Yes | No |
| Pay | Yes | Yes | Yes |

- An expired member keeps her full history, receipts, the timetable, the price list and the pay button (FR-80). Why: she needs the pay button to come back.
- A membership answer never says "paid up". It reports tier and dates only (FR-29). Why: "paid up" is a ruling the app cannot make.

## Plans and changes

- Renewal amounts and durations come only from `MembershipPlan` rows: tier, price in kobo, duration in days, effective from date. The current price is the latest row not in the future (FR-69). Why: one source for every price.
- Every change to tier or expiry writes a `MembershipChange` row: old value, new value, who, when (FR-68). Why: a disputed expiry date can be traced.
- Every staff or owner action that writes data writes an `AuditLog` row: actor, action, entity, and before and after values (FR-75). Why: it makes every change attributable.
