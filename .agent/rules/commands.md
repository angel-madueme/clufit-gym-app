---
trigger: always_on
description: "Use before running any terminal command: allowed scripts, banned commands, clearing the .next cache and how to report."
---

# Commands

Load this file before you run any command in a terminal.

## The scripts

- Read the `scripts` section of `package.json` first. Run only scripts that exist. Never invent one. Why: a made up command wastes time or does harm.
- You may run: the dev server, lint, the type check, the build, and tests marked `no database` (see `.agent/rules/testing.md`). Why: none of them can touch real data.
- Start the dev server once. Do not start a second one. Why: two servers fight over the same port and cache.
- Use the package manager the lockfile names. Do not switch. Ask before any command that adds a package. Why: a switch creates a second lockfile.
- If a script fails twice, stop and report the error line. Why: repeated retries hide the cause and can make it worse.

## Banned

- Every database command in `.agent/rules/database-safety.md`. Why: they connect to a database.
- `git clean`, `git reset --hard`, and any force flag on git. Why: they destroy work.
- `npm audit fix --force`. Why: it can upgrade packages across major versions without warning.
- Global installs. Why: they change the developer's machine, not the project.
- Deleting anything outside the `.next` folder. Why: only `.next` is safe to recreate.
- Any command that prints or sends a secret, such as `printenv`, `echo` of a variable, or `type` or `cat` on an env file. Why: the value would enter the chat.

## First fix for confusing errors

After a structural change, such as a moved file, a new route or a changed config, clear the `.next` cache and restart the dev server. Why: stale build output causes errors that look like code bugs.

- Command Prompt: `rmdir /s /q .next`
- PowerShell: `Remove-Item -Recurse -Force .next`

This is the only delete you may run without asking. The developer's machine runs Windows. ASSUMPTION: from a screenshot of the project folder.

## Reporting

After each command, say in plain words what you ran and what happened. Quote the error line when it failed. Why: the developer reads your report to learn what is going on.
