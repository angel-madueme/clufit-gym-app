---
trigger: always_on
description: "Use for any change that reads, writes, logs or sends member data: private records, the ownership wrapper, consent, retention and exit."
---

# Privacy

Load this file for any change that reads, writes, logs or sends member data.

## Private and shared records

- A private record belongs to one member. A shared record is a card, the same for everyone. Why: the two kinds follow opposite rules. Cards may be searched. Private rows may not.
- Private models: `Member`, `CheckIn`, `LedgerEntry`, `Payment`, `PaymentAttempt`, `MembershipChange`, `MemberSession`, `ActivationCode`, `QuestionLog`, `PrivateAccessLog`, `WrongAnswerReport`, `Handoff`.
- Adding a private model means adding it to this list and to the ESLint ban on retrieval code (PRD 8.3, 9.3). Why: the list is what the build checks. A model missing from it can leak.

## Reading private records

- The member ID comes from the session only. Only `src/server/auth/session.ts` reads the session cookie. Ignore any member ID in a request body (FR-23). Why: a client can send any ID.
- Private reads live in `src/server/private/`. Every export takes the member ID as its first argument. Why: it is hard to write a private read that forgets the member.
- Every function there runs through one wrapper. After the query, the wrapper checks that every returned row belongs to the session member (FR-30). Why: it catches a forgotten WHERE clause at run time.
- If one row does not belong, the wrapper returns nothing, writes a `PrivateAccessLog` row with `violation = true`, and the screen shows the error state. The owner review page shows every violation. Why: a leak must be visible, not silent.
- Every private query writes a `PrivateAccessLog` row. Why: the owner can see who read what.

## What never leaves the database layer

- Private data is never embedded, never written to the vector index, never put in a model prompt and never put in a shared server cache (PRD 7.2, FR-24). This covers attendance, payments, ledger entries, balances, expiry dates, phone numbers, member names, member numbers, question logs and access logs. Why: meaning search over private rows can surface one member's data for another member's question.
- The home screen status payload may be cached on the member's own device only (PRD 8.4, FR-10). Answers are never cached anywhere. Why: the home screen must open fast, and a stale answer about a price is the failure the product exists to prevent.
- The member name list the rules layer loads from the database never goes into a prompt. Why: names are private.
- Application code renders every number in a private answer from a template. The language model never sees a private row (FR-25). Why: a model can invent numbers. Code cannot.
- Never add meaning search over private records. If a task asks for it, the answer is no (PRD 9.3). Why: no filter is careful enough. One forgotten WHERE clause exposes four hundred people.
- Write question text only to `QuestionLog`. Log nothing else from a question. ASSUMPTION: derived from the retention rule in FR-83. Why: retention can only clear text that sits in one place.

## Who sees what

- Staff never see a member's balance or payment history. They see attendance, effective tier and expiry (FR-65). Why: the owner reviews what staff enter, so the two roles check each other.
- The owner review pages show question text (FR-73, FR-83). Show no member name or member number beside it. ASSUMPTION: FR-73 lists the question text and names no member. Ask before linking the two. Why: a question can reveal private details, and the owner needs the wording, not the person.
- Staff and owner screens use their own routes, login and cookie. See `.agent/rules/identity-and-sessions.md`.

## Notice and consent

- The privacy notice shows at activation. The member accepts it before she sets a PIN. The server stores `privacyAcceptedAt` (FR-3, FR-81). Why: consent must come before any data is held.
- The notice says what is stored, who sees it, how long it is kept, that her typed questions are processed by Google's AI service, and how to ask for a copy or deletion. Why: the notice must match what the app does.
- The PRD defines no in app screen for a copy or a deletion. Do not build one. Ask first. Why: unrequested features widen what the app holds.
- The gym is the data controller and the developer is the processor. ASSUMPTION: under the Nigeria Data Protection Act. A lawyer confirms before launch (FR-82, Q-6). Put no legal claim in the app beyond the PRD wording. Why: a wrong legal claim is worse than none.

## AI data

- Only the question text goes to Gemini (FR-85). Why: it is the least the answer needs.
- Test questions never hold real member details. Why: the paid tier logs prompts for a limited period.

## Retention

ASSUMPTION: all periods below. The accountant confirms the financial period (FR-83, Q-6). Why: holding less personal data is safer, and version two needs some history.

| Data | Kept |
|------|------|
| Question text and answer text in `QuestionLog` | 180 days, then the nightly job clears the text and keeps the metadata |
| Attendance and access logs | 24 months |
| Payment records and receipts | 7 years |
| Member identity records | While active, and 24 months after cancellation |

The nightly job clears question text. See `.agent/rules/jobs.md`.

## Exit

When the gym ends the contract, the owner receives a CSV export of all data within 14 days. The developer deletes all data within 30 days of the owner confirming the export (FR-84). This is a contract step. Build no export or delete feature for it unless asked. Why: the contract, not the app, sets these terms.

## The leak test

The two member leak test seeds two members, calls every exported function in `src/server/private/` as member A, and asserts that no row of member B returns (FR-86). It needs a database. Why: it proves the wrapper and the WHERE clauses work together.
