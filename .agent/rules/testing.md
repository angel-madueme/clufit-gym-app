---
trigger: model_decision
description: "Use when adding behavior, fixing a bug or editing a test: test rules, the needs database and no database marks, and how to report results."
---

# Testing

Load this file for every change that adds behavior, fixes a bug or edits a test.

## Rules

- A change that alters behavior adds or updates a test in the same change. Why: a behavior with no test breaks without notice.
- A bug fix starts with a test that fails for the bug, then the fix. Why: it proves the fix works and keeps the bug from returning.
- Never delete, skip or weaken a failing test to make it pass. Fix the code. If the test is wrong, say so and wait for the developer. Why: a weakened test hides the failure it was written to catch.
- Never mock the thing under test. Mock only outside services such as the network. Why: a mocked subject proves nothing.
- Name each test for the behavior it proves, for example "refuses a second check in on the same day". Why: the failure message then tells the reader what broke.
- Tests give the same result every run. Fix the date. Use no real network and no real keys. Test data is fake. Why: a test that varies cannot be trusted.
- Use Vitest (`npm test` / `vitest.config.mts`, the test runner already in the repo) and put tests in `tests/`. Do not add another runner without asking. Why: two runners split the suite.
- The four tests in FR-86 must exist and stay. Their definitions and files are in `.agent/rules/continuous-integration.md`. Why: they guard the privacy, payment and tier rules.

## Who runs what

- Mark the top of every test file with one line: `needs database` or `no database`. Why: it tells you, the developer and the pipeline who may run it.
- You may run a `no database` test. Say which ones you ran.
- You never run a `needs database` test. You write it. The developer, or the pipeline, runs it. Why: running it means connecting to a database. See `.agent/rules/database-safety.md`.

## Reporting

End every response with three lists: tests you wrote, tests you ran with the result, and tests you did not run with the reason. Why: the developer then knows exactly what is proven.
