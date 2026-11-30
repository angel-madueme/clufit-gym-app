---
trigger: always_on
description: "Use before any commit, branch, merge or pull request text: branch names, commit shape, staging and what never to do."
---

# Git

Load this file before any commit, branch or merge step.

## Branches

- Name a branch `feature/ID-short-name` or `fix/ID-short-name`. ID is the PRD requirement number, such as `feature/FR-30-ownership-wrapper`. Use `setup` when no requirement applies. Why: the branch name links the work to its requirement.
- Never commit to the main branch directly. Why: main stays in a state that can be released.

## Commits

- Commit only when the developer asks. Why: the developer reviews before anything is recorded.
- One change per commit. Why: a single change can be reverted on its own.
- Message shape: `type(scope): summary` on the first line, at most 72 characters. Types: feat, fix, test, docs, chore. The body says why and names the requirement ID. Why: a consistent shape makes history readable.
- Before the first commit, check that `.gitignore` lists `.env*` (except `.env.example`), `.next` and `node_modules`. Why: those files must never be committed.
- Stage files by name. Never run `git add .` or `git add -A`. Run `git status` before every commit and read it. Why: a blanket add picks up secrets and generated files.

## Pull requests

- Never open, merge or close a pull request. The developer does. Why: a pull request starts the review, and the developer decides when a change is ready for it.
- Before you write pull request text, run `git status` and the checks that `.agent/rules/commands.md` allows. If the working tree holds changes you did not make, stop and tell the developer. Never stash, discard or overwrite them. Why: a pull request built on top of unseen changes hides them from the reviewer.
- When the developer asks for pull request text, write a title in the commit shape and a body with four parts: the requirement ID, what changed, the tests with their results, and the list of checks left for the developer. Why: the reviewer should not have to hunt for any of it.

## What you never do

- Never force push. Why: it overwrites other people's work.
- Never rewrite history: no rebase, no `reset --hard`, no amend of a commit that has been pushed. Why: an agent with shell access will otherwise rebase over the developer's work.
- Never commit a secret or any `.env` file. Why: git history keeps it forever.
- Never commit generated files: build output, `.next`, `node_modules`, or anything the build can recreate. The lockfile is committed. Why: generated files bloat the repo and cause conflicts.
- Never delete a branch. Why: the developer decides what to remove.
- On a merge conflict, stop and ask. Why: a wrong resolution loses work without notice.
