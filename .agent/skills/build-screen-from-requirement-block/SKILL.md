---
name: build-screen-from-requirement-block
description: Use when asked to build, change or fix a member, staff or owner screen that has a requirement block in section 6 of docs/clufit-prd.md. Turns the block into built states, one check per criterion and a report.
---

# Build a screen from its requirement block

## Steps

1. Find the block and check the gates.
   - Open `docs/clufit-prd.md` and find the requirement block for the screen.
   - Read section 14. If a gate or open question names part of this block, build only the parts it does not name. Report the rest to the developer.
   - Check: you can name the block (for example FR-63) and say which gate, if any, names it.

2. Write the checklist.
   - Copy the flow, the empty state and the error state.
   - If the block has an Acceptance criteria list, copy every criterion.
   - If it has none, write one criterion for each sentence that says what the screen must do or must never do. Mark each one "derived".
   - Check: the criteria in your checklist match the block's list, or match its counted sentences.

3. List every piece of text the screen shows.
   - Find the exact string for each one in `.agent/rules/member-copy.md`.
   - If a string is missing, follow the missing-string rule in that file.
   - Check: every text has a matching string or a recorded question to the developer.

4. Build the states the block names, in this order: success, empty, error.
   - Check: each state in your checklist has a matching piece of code.

5. Write one test for each criterion that code can test.
   - Name each test with the words of its criterion.
   - Mark each test as `.agent/rules/testing.md` requires.
   - Check: each testable criterion has exactly one test.

6. Make the developer list.
   - Add every criterion that needs a database, a migration or a live payment, as `.agent/rules/database-safety.md` says.
   - Add every criterion that code cannot test, such as speed on a slow connection or page size. Write the reason beside it.
   - Check: every criterion is in the test list or the developer list, never both.

7. Run the tests the agent is allowed to run, using only commands `.agent/rules/commands.md` allows. Then report a table with one row per criterion.
   - Columns: criterion, "from PRD" or "derived", test name, who runs it (agent or developer), result (pass, fail or not run).
   - Check: the table has the same number of rows as your checklist.

## Done when

The table has a row for every criterion in the checklist. Each row has a named test or a developer reason. The report names any gate from step 1 that held work back.
