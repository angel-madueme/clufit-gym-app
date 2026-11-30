---
trigger: model_decision
description: "Use for any change to check in, the daily code or attendance records."
---

# Check in

Load this file for any change to check in, the daily code or attendance records.

## The flow (FR-31 to FR-38b)

1. The member taps "Check in" and types the four digit code from the desk board.
2. The client posts to `POST /api/checkin`.
3. The server compares the code with the code for the current business day and checks the time against opening hours.
4. On a match it writes one `CheckIn` row with source CODE.

## Rules

- The daily code is created on the first read after 04:00, by an idempotent upsert on gym and date. No scheduled job creates it. Why: two requests at 04:01 must produce one code, and a job would add a failure point.
- A code works from 04:00 until 03:59 the next morning, within opening hours. A check in takes the business date of the code that matched. Why: a gym day can run past midnight.
- Opening and closing times come from the `Gym` record. A check in outside them is refused whatever the code. ASSUMPTION: default hours 06:00 to 22:00 until the owner confirms (Q-5). Why: it limits remote check ins.
- One member has at most one `CheckIn` row per business day. A second attempt writes nothing. Why: days trained must be a real count.
- Staff may regenerate the code once per business day. The old code stops at once. Why: a leaked code can be replaced.
- Three wrong codes in five minutes cause a 60 second wait. Eight wrong codes in a business day lock that member's check in until the next business day. Why: it stops guessing a four digit code.
- A member past grace cannot check in. The screen shows the renewal amount and the pay button instead. Why: a check in claims a visit the gym did not sell.
- Check in needs one tap after the code is typed. No confirmation dialog. Why: the member is standing at the door with a phone.
- A manual check in has source MANUAL and the staff ID. A code check in has source CODE. Staff record manual check ins for members with dead phones (FR-62). Why: the two must be told apart in review.

## What the code does not do (FR-36)

The code deters casual remote check ins. It does not prove presence, because a member can photograph the board and share it. Read check in numbers against the desk tally, never alone. Why: attendance is easy to inflate.

## Anomaly flags (FR-38)

The owner review page flags any day where check ins exceed 150 percent of that weekday's trailing four week average, and any burst of more than ten check ins from different devices within sixty seconds. ASSUMPTION: these thresholds are starting values to tune in the pilot. Why: they show where the shared code leaked.

## Timing target

Check in finishes in under 3 seconds on a warm 3G connection and under 6 seconds on a cold start. ASSUMPTION: these numbers.

## Tests

- The same code entered twice on one day produces one row.
- Yesterday's code is rejected after 04:00.
- A check in outside opening hours is refused.
- Two requests at 04:01 create one code.
- A manual check in is distinguishable from a code check in.

Wording for errors is in `.agent/rules/member-copy.md`.
