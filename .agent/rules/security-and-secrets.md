---
trigger: always_on
description: "Use for any change that touches keys, env files, auth, cookies, webhooks, input handling or logging. Secrets, request checks and log rules."
---

# Security and secrets

Load this file for any change that touches keys, env files, auth, cookies, webhooks, input handling or logging.

## Secrets

- Never read, print, log, echo or commit the value of a secret. This covers keys, tokens, passwords, PINs, codes and cookie values. Why: a value that enters the chat, a log or a commit is leaked for good.
- Do not open any `.env` file. You may open `.env.example`. Why: the example gives every name you need. The real file holds values you must never see.
- Never hardcode a secret in code, tests, comments or docs. Why: code gets copied, committed and shared.
- Secrets live in environment variables. One config module reads them, checks each one is present at startup and fails fast when one is missing. No other file reads the environment. Why: a missing key then fails at startup, not in the middle of a payment. One reader is also easy to audit.
- A secret never reaches the browser. In Next.js only variables that start with `NEXT_PUBLIC_` reach the client. Never give a secret that prefix. Why: anything in the client bundle is public.
- If a secret shows up in output, a log or a commit, stop and tell the developer at once. Why: a leaked key must be replaced quickly.

## The .env.example file

- It lists every variable name and no real value. Why: the file can be shared and committed safely.
- Group the names by purpose. Give each group a short title and one plain sentence describing it. Put a blank line between groups. Why: the developer can scan it and fill it in without guessing.
- Add a new variable in the same change that first uses it. Why: a missing line breaks setup for the next person.

## Requests and input

- Every route handler starts with a check: a session, a secret header or a signature. A route with no check carries a comment that says why it is public. Why: a forgotten check is an open door.
- Validate every input on the server: type, length and allowed values. Why: the client can send anything.
- Check that the Origin header matches the app URL on every request that changes data. Why: it stops other sites from making a member's browser send requests.
- Cookies are HttpOnly, Secure and SameSite=Lax. Why: scripts cannot read them, they travel only over HTTPS, and other sites cannot attach them to side requests.
- Rate limit every login and code endpoint. The Clufit limits are in `.agent/rules/identity-and-sessions.md`. Why: it stops guessing.
- Compare secrets and signatures with a constant time comparison. Why: an ordinary comparison leaks timing hints.
- Hash passwords with a deliberately slow hash, such as scrypt. Never store one in plain form. Why: a stolen database should not reveal passwords.
- Verify a third party webhook on the raw request body before any write. A bad signature changes nothing. Why: anyone can post to a public URL.
- Never render user text as raw HTML. Why: it stops script injection.

## Logging

- Log IDs and outcomes. Never log request bodies that may hold passwords, PINs, codes, tokens or card data. Why: logs are copied around and kept for a long time.
- Error responses show a fixed message. They never show stack traces, query text or raw error messages. Why: details help attackers and confuse users.
