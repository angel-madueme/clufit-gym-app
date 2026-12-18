---
trigger: model_decision
description: "Use when writing or changing any text a member, staff officer or owner sees: the fixed strings."
---

# Member copy

Load this file when you write or change any text a member, staff officer or owner sees.

## Rules

The fixed Privacy Policy and Terms of Service text lives in `src/content/legal-copy.ts`. Preserve its wording, punctuation and order exactly.
The fixed authentication screen text lives in `src/content/auth-copy.ts`. Preserve its wording and punctuation exactly.
The approved auth behavior in PRD 6.1 supersedes the legacy activation/no-session/identity-tick rows below; those exact strings are retained for historical reference, not for the new auth flow. The fixed legal and auth content also needs a later copy review for retired PIN, desk-code, one-device and email statements. Do not rewrite those strings in a documents-only task. New match-refusal, email, verification-banner and pop-up strings require approval before implementation.
The auth consent links use the screen reader description "Opens in a new tab." The password toggle keeps the accessible name "Show password" and exposes its state with `aria-pressed`.
The approved sign-up supporting line is "Link your membership to see your details and get answers anytime." The member number hint is "Your gym will provide this." The social buttons show "Google" and "Apple", retaining their existing accessible names.

### Approved sign-up messages and authentication emails (FR-1, FR-2, FR-7, FR-8a, FR-8b)

| Where | Exact text |
|-------|-----------|
| Sign-up refusal (no match, member already has an account, or email already used) | "No membership matches these details. The front desk can check your record and get you signed up." |
| Wrong email or password at sign-in | "Incorrect email or password. Check them and try again." |
| Sign-out button label | "Sign out" |
| Delete account button label | "Delete account" |
| Delete account dialog title | "Delete your account" |
| Delete account dialog text | "Your account will be deleted in 30 days and you will be signed out everywhere. We will keep your membership and payment records. To confirm, type your email address below." |
| Delete account field label | "Email address" |
| Delete account confirm button | "Delete account" |
| Delete account cancel button | "Cancel" |
| Delete account wrong email | "That email does not match your account. Check it and try again." |
| Delete account scheduled snack bar | "Your account is scheduled for deletion." |
| Deletion scheduled email subject | "Your Clufit account is scheduled for deletion" |
| Deletion scheduled email heading | "Account deletion scheduled" |
| Deletion scheduled email text | "Your Clufit account will be permanently deleted in 30 days. Your gym keeps your membership and payment records. If you did not ask for this, ask at the front desk now." |
| Deletion scheduled email footer | "Need help? Ask at the front desk." |
| Breached password | "This password is not safe to use because it has leaked online. Choose a different one to keep your account safe." |
| Rate limit (and locked account at sign-in) | "Too many attempts. Wait a little while, then try again." |
| Generic auth error | "Something went wrong on our side. Try again in a moment." |
| Password checklist heading | "Your password must contain:" |
| Password checklist items (in order) | "At least 8 characters", "An uppercase letter", "A lowercase letter", "A number", "A symbol" |
| Password checklist screen-reader prefixes | "Met" / "Not met" |
| Verify banner text | "Verify your email to see your membership." |
| Verify banner button | "Verify email" |
| Verify pop-up title | "Verify your email" |
| Verify pop-up text | "Enter the 6-digit code we sent to {email}." |
| Verify pop-up button | "Verify email" |
| Countdown label | "Resend code in" |
| Resend button | "Resend code" |
| Resend confirmation snack bar | "New code sent." |
| Verification success snack bar | "Your email has been verified." |
| Wrong code error | "That code is not right. Check it and try again." |
| Expired code error | "That code has expired. Request a new one." |
| Too many wrong codes error | "Too many wrong codes. Request a new one." |
| Modal and snack bar close button accessibility label | "Close" |
| Verification code box accessibility labels | "Digit 1 of 6" to "Digit 6 of 6" |
| Verification email subject | "Your Clufit verification code" |
| Verification email heading | "Verify your email" |
| Verification email body text | "Enter this code in Clufit to confirm your email and see your membership." |
| Verification email expiry text | "This code expires in 10 minutes." |
| Verification email footer | "Did not sign up? Ignore this email and nothing will change." |
| Welcome email subject | "Welcome to Clufit" |
| Welcome email heading | "Welcome to Clufit" |
| Welcome email body text | "Your account is ready. See your membership, check in and get answers from your gym anytime." |
| Welcome email button | "Open Clufit" |
| Welcome email footer | "Need help? Ask at the front desk." |
| Lock email subject | "Someone tried to sign in to your Clufit account" |
| Lock email heading | "Your Clufit sign-in is paused" |
| Lock email body text | "Too many wrong passwords were entered on your account, so Clufit paused sign-in to keep it safe. If it was you, try again later. If not, reset your password now." |
| Lock email button | "Reset password" |
| Lock email footer | "Need help? Ask at the front desk." |
| Forgot password confirmation | "Check your inbox. If an account exists for that email, we sent a reset link." |
| Set new password title | "Set a new password" |
| Set new password text | "You will be signed out on every device, so you can sign in fresh." |
| New password field label | "New password" |
| Save password button | "Save password" |
| Expired/used reset link error | "This reset link has expired or was already used. Request a new one." |
| Request new reset link | "Request a new link" |
| Password updated snack bar | "Your password has been updated. Sign in to continue." |
| Reset email subject | "Reset your Clufit password" |
| Reset email heading | "Reset your password" |
| Reset email body text | "Choose a new password using the button below. This link works once and expires in 1 hour." |
| Reset email button | "Reset password" |
| Reset email footer | "Did not ask for this? Ignore this email and your password stays the same." |
| Password changed email subject | "Your Clufit password was changed" |
| Password changed email heading | "Password changed" |
| Password changed email body text | "Your Clufit password was just changed, and you were signed out on every device. If it was not you, reset it again now." |
| Password changed email button | "Reset password" |
| Password changed email footer | "Need help? Ask at the front desk." |

- The strings below are fixed. Never reword them, shorten them or add to them. Why: wording on money and refusals has trust and legal weight, and the owner approved this wording.
- Words in capitals are filled in by code: NAME, DATE, AMOUNT, PERIOD, TIER, GRACE_END. AMOUNT reads like "15,000 naira" (FR-26). PERIOD is a month name such as "July". DATE and time follow the format rule below. Why: a guessed format may confuse members.
- In a refusal, name a specific person. Never write "the front desk" in place of a name. Offer no near answer. Why: a named person is someone she can reach, and a near answer looks like an answer.
- Report money. Never rule on it. Never write "You owe AMOUNT". Never write "paid up". Why: the app reports records. The gym decides disputes.
- If a string you need is not here, stop and ask. Do not invent one. Why: invented text is untested wording.
- DATE reads like "15 Jan 2026" (day, fixed list of three-letter month names, four-digit year; never use Intl) and time reads like "14:05" on the 24-hour clock.

## Refusals (FR-53)

| Reason | Exact text |
|--------|-----------|
| Records silent, low similarity, unclear, blocked or error | "I do not have that in the gym's records." |
| MEDICAL | "I cannot answer questions about injuries or health. Please speak to NAME or your doctor." |
| OTHER_MEMBER | "I cannot share anything about other members." |
| DOOR_ACCESS | "I cannot tell if the door will open. Please ask NAME." |
| MONEY_DECISION | "Refunds, waivers, discounts and cancellations are decided by the gym. Please ask NAME." |
| STAFF_CONDUCT | "Please raise that with NAME or the owner directly." |

The handoff button reads "Send this to NAME."
The wrong-answer control (FR-57) reads "This is wrong".

## Errors and limits

| When | Exact text |
|------|-----------|
| Fewer approved cards than the minimum (FR-20) | "Clufit is not ready yet. Ask at the front desk." |
| A stage budget is breached (FR-22) | "I cannot reach the gym's records right now" and the handoff |
| A private read fails (FR-30) | "I cannot read your records right now" and the handoff |
| Card is past one review interval (FR-19) | Add "This was last confirmed on DATE." |
| Payment could not start | "Payment could not start. Try again or pay at the desk." |

## Money and membership (FR-26, FR-28, FR-29)

| When | Exact text |
|------|-----------|
| Balance owed | "Our records show AMOUNT outstanding for PERIOD." |
| Negative balance | "Our records show a credit of AMOUNT." |
| End of every balance answer | "Payments recorded here up to DATE." |
| Latest closeout over two days old | "The desk has not confirmed recent payments. Ask the desk before relying on this." |
| Membership | "Your tier is TIER. Your membership runs to DATE." |
| Membership in grace | Add "It ended on DATE. Premium cards stay on until GRACE_END." |
| Membership expired | "It ended on DATE." |

The minimal authenticated dashboard shell heading is "Home", stored in `authCopy.home.title` in `src/content/auth-copy.ts`. This does not replace the separate unrouted home-screen copy placeholders.

## Home screen (FR-10, FR-11)

| When | Exact text |
|------|-----------|
| Network fails and cached values show | "Last updated" and the time |
| Balance on the home screen | "Recorded up to DATE" |
| Cached balance older than 24 hours (FR-11) | "Open to refresh." |
| Home screen error state (Phase 2 setup decision; no handoff button) | "I cannot read your records right now" |

## Empty states

| When | Exact text |
|------|-----------|
| No check ins in the range | "No check ins recorded for PERIOD." |
| No payments | "No payments recorded yet. Ask the front desk if you paid in cash." |
| Nothing due | "Nothing due." |

## Activation and check in

| When | Exact text |
|------|-----------|
| No session | "Ask at the front desk for a code." |
| Bad activation code | "That code is not valid. Ask the front desk for a new one." It never says which part failed |
| Wrong check in code | "That is not today's code. Check the board at the desk." |
| Second check in in a day | "You are already checked in today" |
| Check in locked after too many wrong codes | "Ask the desk." |

## Payment waiting states

| When | Exact text |
|------|-----------|
| Polling ended without confirmation (FR-40) | "The gym is confirming your payment." |
| Pending attempt on reopen (FR-46) | "We are confirming a payment of AMOUNT from DATE." |

## Staff screens

| Where | Exact text |
|------|-----------|
| Identity tick (FR-1) | "identity checked in person" |
| Daily code (FR-31) | "Write this on the board." |
| After a desk payment (FR-63) | "Recorded AMOUNT for NAME." |
| Closeout (FR-64) | "All cash and transfers for today are entered." |

## Marketing page closing CTA (FR-87)

| Element | Exact text |
|---------|-----------|
| Headline | "Make your next visit easier." |
| Body | "Spend more time training and less time sorting out your membership." |
| Button | "Get Started" |
| Navigation link | "Features" |

## No PRD text exists for these. Ask before you write them.

- The after hours handoff sentence (FR-52).
- The working state shown after 2 seconds (PRD 7.9).
- Home screen UI labels currently stubbed with `[copy needed: ...]`: home page heading, membership status label, days trained label, days trained unit, suggested questions heading, and tapped question response.

## Open decision

Several fixed strings open with "I": the first refusal, the stage budget error and the private read error. The developer's standing copy rule is that no sentence opens with "I". Until the developer decides, use the PRD wording above. Do not change them yourself. Why: the decision is the developer's, and a silent rewrite would hide it.

The sign-up phone label, placeholder and phone validation messages are retired and removed from auth-copy.ts. Optional phone collection is deferred to settings, outside this branch.

## Google sign-up completion

- Title: "Find your membership"
- Supporting line: "Enter your 6-digit member number to link your membership to your Google account."
- Button: "Continue"
- Failure message: "Google sign-in did not work. Try again or sign in with your email."
- The screen reuses the existing member number label, placeholder, hint, refusal and rate-limit messages, consent line and "Back to sign in" link.
