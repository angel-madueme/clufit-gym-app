---
trigger: model_decision
description: "Use for any change to how a question is classified, answered, refused or checked: rules layer, router, answer step, grounding check and time budgets."
---

# AI pipeline

Load this file for any change to how a question is classified, answered, refused or checked.

## Order of steps

1. The server reads the member ID and effective tier from the session. The question is at most 400 characters. Why: a long input costs more and can carry injected instructions.
2. Daily cap and rate limit (FR-21).
3. Rules layer in `src/server/router/rules.ts`. It runs before any network call. A hit refuses with no model call and writes `REFUSED_POLICY` with `refusedBy = RULES`. Why: a model is probabilistic, and the medical and other member boundaries must not depend on a model behaving.
4. Router model call, JSON only (see The router).
5. Shared path: embed the question, search, drop weak matches, answer, check. Private path: no retrieval and no model call beyond the router. See `.agent/rules/privacy.md`.
6. Write one `QuestionLog` row before returning. Why: the owner's weekly review reads it.

Tapped suggested questions (FR-12):
- A tapped private question skips the router and the model. It runs the private path.
- A tapped shared question with a pinned card skips the router and the embedding step. It loads the card's chunks.
Why: it is faster, cheaper and cannot misclassify.

## Models

- All model names and the embedding size sit in environment variables behind one module, `src/server/ai/client.ts`. Never write a model name in other code. Why: models change, and one module means one place to edit.
- Variables: `GEMINI_API_KEY`, `GEMINI_ROUTER_MODEL`, `GEMINI_ANSWER_MODEL`, `GEMINI_EMBED_MODEL`, `EMBED_DIM`.
- Starting values: language model `gemini-2.5-flash`, embedding model `gemini-embedding-001` at 768 dimensions, vectors normalised to unit length. ASSUMPTION: these names and the paid tier exist as described. Verify at ai.google.dev before writing code (PRD 7.1).
- Temperature is zero. Why: the same question should give the same answer.
- Embed cards as `RETRIEVAL_DOCUMENT` and questions as `RETRIEVAL_QUERY`. Why: the embedding model scores them better that way.
- Changing the embedding model means re embedding every card and recalibrating the threshold. See `.agent/rules/retrieval-and-vectors.md`.

## The rules layer

- It is deterministic and case insensitive. Stems match as word starts, so `injur` matches "injury". Why: no model is involved, so the result never varies.
- Categories: MEDICAL, OTHER_MEMBER, DOOR_ACCESS, MONEY_DECISION, STAFF_CONDUCT. The exact patterns are in PRD 7.3. Copy them. Do not invent patterns. Why: the owner reviews that list at gate three.
- A first name alone never triggers a refusal outside the PRD patterns. Day names and common word names (Sunday, Friday, grace, faith, peace, gift) trigger only on a full name match. A member's own name never triggers. Why: a false refusal is a lost answer.
- The member name list loads from the database and refreshes hourly.
- The Sunday test guards the worst false refusal. See `.agent/rules/continuous-integration.md`.

## The router

- One call. It returns JSON only, checked against a schema in code. Why: a free text reply cannot be trusted by code.
- The JSON has four fields: `intent`, `date_from`, `date_to`, `refusal_reason`.
- Intents: SHARED_QUESTION, PRIVATE_ATTENDANCE, PRIVATE_BALANCE, PRIVATE_MEMBERSHIP, REFUSED_POLICY, UNCLEAR.
- Copy the prompt from PRD 7.4 word for word. The member's question goes inside `<question>` tags as data. Why: the model must never follow instructions typed by a member.
- Returned dates must fall inside a five year window. A date outside it makes the intent UNCLEAR.
- Invalid JSON, intent UNCLEAR, a timeout or any error gives the no answer response and the handoff. Never retry the question against the answer step (FR-14). Why: a retry would let a failed check become an answer.

## The answer step

- Copy the prompt from PRD 7.7 word for word.
- The model sees only the surviving card chunks. It never sees private data.
- If retrieval returns nothing, never call the model (FR-18). Why: with no card, any answer would be invented.
- Every shared answer shows the source card body and its last confirmed date. An answer with no source card is never shown (FR-17). Why: the member can check the answer against the gym's own words.

## The grounding check

Run in code after every shared answer (PRD 7.7). Why: prompts can be ignored. Code cannot.
1. Remove commas, colons, full stops and currency symbols from the answer, the chunks and the question.
2. Extract every run of digits from each.
3. Every run of digits in the answer must appear in the chunks or the question.
4. Reject an answer over two sentences, over 300 characters, or holding a URL.

On failure, do not repair the answer. Discard it, return the no answer response with the handoff, and write `BLOCKED_UNGROUNDED`. Why: a repaired answer is a new, unchecked answer.

## Time budgets (PRD 7.9)

| Stage | Budget |
|-------|--------|
| Rules layer | 50 ms |
| Router call | 3 s |
| Embedding call | 2 s |
| Vector query | 1 s |
| Answer call | 5 s |
| Hard ceiling | 11 s, then the error state and the handoff |

A visible working state appears after 2 seconds. Why: members use slow phones and networks, and a silent wait looks broken.

## Limits and outcomes

- Each member may ask 30 typed questions a day. `POST /api/ask` allows 10 requests a minute per member. Tapped private questions do not count. ASSUMPTION: these limits (FR-21). Why: they stop abuse and keep the Gemini bill small.
- A Gemini rate limit error shows the error state and the handoff, and writes `RATE_LIMITED`.
- Never fall back to general knowledge, on any error (FR-22). Why: the product exists to answer only from the gym's records.
- `QuestionLog.outcome` takes only these values: `ANSWERED_SHARED`, `ANSWERED_PRIVATE`, `NO_ANSWER`, `REFUSED_POLICY`, `BLOCKED_UNGROUNDED`, `RATE_LIMITED`, `ERROR`.
- Write `QuestionLog.topScore` on every question. Why: the threshold is tuned on real scores in week two of the pilot.

## Wording

Refusals and error texts are fixed. They live in `.agent/rules/member-copy.md`.
