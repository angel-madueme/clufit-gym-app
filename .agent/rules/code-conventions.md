---
trigger: glob
globs: "**/*.ts, **/*.tsx, **/*.mts, **/*.mjs, **/*.css"
description: "Use when adding or editing any code: TypeScript style, module boundaries, error handling and how wide a change may be."
---

# Code conventions

Load this file for every change that adds or edits code.

## TypeScript

- Strict mode on. No `any`. No `@ts-ignore` unless a comment on the same line gives the reason. Why: the type checker only protects code it can see.
- Name things by what they do. A function name states its job. Use kebab-case file names, as the PRD paths do. Why: a reader finds code by name.
- One purpose per module. Split a file that grows past 300 lines. ASSUMPTION: 300 is a starting size, not a measured limit. Why: small modules are easier to review and to test.
- Comments explain why. They never repeat what the code says. Why: repeated comments go stale.
- No dead code and no commented out code. Leave no `console.log` behind. No TODO without a requirement ID next to it. Why: leftovers hide real problems and leak data into logs.

## Boundaries

- Each outside service is touched in exactly one module: the database, the AI model, the payment gateway. The rest of the code calls that module. Why: a change of vendor or version then touches one file.
- Server code is never imported into a client component. Why: it would ship server code, and maybe secrets, to the browser.
- One shared, action-aware Zod schema in `src/validation/auth.ts` validates every form on both client and server. The server always validates again, regardless of client success. Do not duplicate form/password rules in components or routes; shared code imports no server-only modules or secrets.
- Normalize ordinary text spaces and email case while preserving name capitalization. Passwords trim only at the ends, preserving every internal character. Define this once and reuse it for validation, breach lookup, argon2id hashing and sign-in comparison. Sign-up/reset require 8 to 128 characters with at least one uppercase letter, one lowercase letter, one number and one symbol (non-letter, non-digit, non-whitespace; internal spaces allowed); sign-in only trims and requires nonempty input. Opaque codes/tokens do not use prose normalization.
- The Pwned Passwords range check is a separate server-only boundary after shared validation at sign-up/reset, not a client network refinement or sign-in check. Send only a five-character SHA-1 prefix with `Add-Padding: true`, use a two-second timeout and the fail-open policy in `security-and-secrets.md`. Never use SHA-1 to store passwords.
- Put server form limits behind one small function and keep their constants in one place: twenty failed attempts per IP per fifteen minutes; five wrong passwords/membership matches per account/member number with a one-hour lock. IP counts are in memory and the store is replaceable; `User.failedLogins` and `lockedUntil` are database state. Never scatter independent route counters or silently add Redis.
- Read IP addresses in one helper only. Its comment must name the host-set trusted header and forwarding guarantees once hosting is selected. All limit responses use HTTP 429, `Retry-After` and the same approved message, without disclosing account existence. Passwords, codes, tokens and full email bodies must never enter logs.
- Auth screens use TanStack Query for server state. Client validation and query state never substitute for server session/verification/ownership checks. Never persist credentials or auth query payloads in browser storage.
- Email has one boundary at `src/server/email/`, using nodemailer and Next.js `after()` only. No other email library is approved. Copied email theme colors are the narrow no-hex exception and require a token-sync test; see `email.md`.
- Start every module under `src/server/` with `import "server-only";` so the build fails if a client component imports it. ASSUMPTION: the `server-only` package is the guard, and the PRD does not name it. It is not yet installed in `package.json`; ask before adding it when creating the first `src/server/` module. Why: the build then catches a leak that a reviewer could miss.

## Errors

- Throw typed errors. Catch an error only where you can show a fixed message, retry safely or write a log row. Otherwise let it pass up. Why: a catch with no action hides failures.
- Never swallow an error with an empty catch. Why: a silent failure is the hardest to find.
- Users see a fixed message. They never see raw error text. See `.agent/rules/security-and-secrets.md`.

## Scope of a change

- Change only what the task names. Do not refactor, rename or reformat code you were not asked to touch. Why: a small change is easy to review. A wide one hides mistakes.
- Follow the lint and format settings already in the repo. Do not change them. Why: the pipeline enforces them. See `.agent/rules/continuous-integration.md`.
- Prefer built in features of the framework and the language over a new package. When `AGENTS.md` makes you ask first, say what the package does, why built in code is not enough and whether it is maintained. Why: every package adds upkeep and risk.
- The approved authentication design names argon2id, Zod, TanStack Query and nodemailer. Record these choices in documents now; a documents-only task installs nothing. Package installation still follows the developer's authorization for the implementation task.
