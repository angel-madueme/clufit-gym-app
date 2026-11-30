---
trigger: model_decision
description: "Use for any change to card search, card indexing, chunking, freshness or the vector table."
---

# Retrieval and vectors

Load this file for any change to card search, card indexing, chunking or the vector table.

## Position

- Vectors live in PostgreSQL with the `pgvector` extension. No separate vector service (PRD 9.1). Why: one database means tier filtering and ranking run in one query, with no sync bugs.
- Only chunks of the current APPROVED version of an APPROVED card are embedded (PRD 9.2).
- Nothing private is ever embedded. See `.agent/rules/privacy.md`.

## Where the code lives

- `src/server/retrieval/search.ts` reads chunks with `$queryRaw`. `src/server/retrieval/index-card.ts` writes chunks with `$executeRaw`. These two files hold the only raw SQL in the codebase. Why: raw SQL is where mistakes hide, so it stays in two places.
- Never call `cardChunk.create` or `cardChunk.update`. Why: the vector column is declared with `Unsupported`, so the Prisma client cannot write it, and a CHECK constraint requires it.
- Bind every parameter. Never join strings into SQL. Why: it stops SQL injection.
- Nothing under `src/server/retrieval/` imports `src/server/private/` or names a private model. Why: it keeps private data out of the search path. The build checks it.

## The search

Copy the query from PRD 10.5. It must keep every condition below in the WHERE clause, before ranking (FR-16). Why: filtering before ranking means she is ranked only against cards she may see.
- The card status is APPROVED.
- The version status is APPROVED and it is the card's current version.
- The card is not past its hard stop (last confirmed plus two review intervals).
- The chunk's minimum tier is in the member's allowed tiers.

Other rules:
- Build the allowed tier list in code from `effectiveTier`. Never read it from the request. Premium in good standing gets BASIC and PREMIUM. Everyone else gets BASIC. Why: a client could otherwise ask for Premium cards.
- Compare the enum column as text against a text array. Why: passing a JavaScript array as an enum array is fragile.
- Order by cosine distance and take five.
- Similarity is one minus distance. Drop results below 0.70 in application code. ASSUMPTION: 0.70 is a starting value, tuned in week two of the pilot (PRD 7.5, 9.7). Why: a weak match is worse than no answer.
- Never filter tiers after ranking. Why: a Basic member would get an empty result while her matching card sat at rank six.

## Chunking (PRD 9.4)

- A body under 250 words is one chunk. The text is the title plus the body.
- A longer body splits on blank lines into chunks of at most 200 words. Each chunk starts with the title. Why: a chunk must never lose its subject.
- A timetable gets one chunk per day of the week. Each starts with the day name. ASSUMPTION: per day chunking. Why: "what time is the Saturday class" should match the Saturday chunk.
- Each chunk carries `category` and `minTier`, copied from the version. Why: tier filtering then needs no join for the tier.

## Freshness

Each card has a review interval in days. Defaults (FR-19, ASSUMPTION):

| Category | Days |
|----------|------|
| Timetable | 7 |
| Prices, rules, access hours, guest policy, cancellation terms | 30 |
| Training plans, trainer guidance | 90 |

- Past one interval, the answer adds the "last confirmed" sentence (see `.agent/rules/member-copy.md`).
- Past two intervals (the hard stop), the card is excluded from search. Why: a stale record is worse than none.
- A reconfirm with no edit changes only `lastConfirmedAt` and does not reindex.

## Indexing an approved version (PRD 9.6)

1. Chunk the body. No database writes.
2. Embed every chunk, with retries, outside any transaction. The PRD gives no retry count. Ask the developer before you choose one.
3. If any embedding fails, stop. The approval fails and nothing in the database changes. Why: a card must never be live and unindexed.
4. Open one short transaction: delete the previous version's chunks, insert the new chunks, mark the old version SUPERSEDED, mark the new version APPROVED, set the card's status, current version and last confirmed time, stamp the approver, write an `AuditLog` row. Commit.

Never hold a transaction open across a network call. Why: a slow embedding call would lock the database.

| Event | What happens |
|-------|--------------|
| Owner rejects a version | Nothing is embedded. The version is REJECTED |
| Card is retired | `Card.status` becomes RETIRED. Search stops returning it at once. Chunk deletion is cleanup |
| Minimum tier changes | A new version goes through approval. Chunks update in place with no new embedding |
| Embedding call fails | The version stays PENDING_APPROVAL |

## Index

- Ship with no approximate index. Add the HNSW index in PRD 10.3 only when chunks pass 5,000. Why: under 300 chunks an exact scan is fast, and the index would slow every reindex.
- No B tree index on `minTier`. Why: two values over a few hundred rows is ignored by the planner.

## Changing the embedding size

Change `EMBED_DIM`, the schema line and the column type together, in one migration. Then re embed every card and recalibrate the threshold. The developer runs the migration (`.agent/rules/database-safety.md`). Why: a mismatch between the model's size and the column breaks every write.
