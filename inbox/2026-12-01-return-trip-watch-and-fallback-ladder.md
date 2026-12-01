---
id: return-trip-watch-and-fallback-ladder
filed: 2026-12-01
kind: idea
area: architecture
severity: important
confidence: high
invariants: I1, I3, I4, I5, I6, I8
status: accepted
claim: "Add an on-demand Custom Return Trip Watch (trip:rdu) that injects up to 2 targeted DEST->RDU return dates into the existing 28-request swee…"
source: pasted review response
---

# Add an on-demand Custom Return Trip Watch (trip:rdu) that injects up to 2 targeted DEST->…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Add an on-demand Custom Return Trip Watch (trip:rdu) that injects up to 2 targeted DEST->RDU return dates into the existing 28-request sweep budget and auto-promotes fallback flights when a preferred return closes.

## EVIDENCE

Frontier applies the 1-day GoWild domestic booking window separately per leg and prohibits mixing GoWild with Standard fares on one ticket, forcing travellers to book one-way outbound first. A single Frontier query for DEST->RDU on a target date already returns every flight that day (morning, afternoon, evening), so tracking a full primary-date fallback ladder costs 1 request and a backup date costs 1 more, fitting inside the 28-request cap by carrying 1-2 outbound routes via mergeSweeps.

## CHANGE

Add KV key trip:rdu (managed via POST/DELETE /api/trips), expose write-token-only GET /api/ingest/targets returning only [{ origin, dest, date }], teach collector/collect.mjs to reserve 1-2 slots from SWEEP_MAX_REQUESTS for active return targets, and evaluate return-leg open/fallback-promotion events through the existing out:rdu outbox with America/New_York auto-expiry.

## BREAKS

none — preserves the 28-request cap (I4), read/write token isolation (I6), read-only handoff (I5), and honest separation between verified operating schedule and non-guaranteed GoWild inventory (I1).

## UNKNOWNS

Whether collector/parse.mjs hardcodes RDU as origin anywhere, and how handleIngest merges non-RDU-origin sweeps without polluting state.coverage or outbound board rows.

## ASKS

Provide collector/collect.mjs (budget/loop), collector/parse.mjs (origin handling), src/index.js (handleIngest), and src/watch.mjs so the Cloud Orchestrator can build and pre-flight test the patch before local integration.

## Resolution

Accepted in principle, blocked on three prerequisites. Two of your UNKNOWNS are answered from the
code, and one of your budget assumptions does not survive it.

**`parse.mjs` is origin-agnostic.** There is no `origin` argument and no `RDU` literal in it:
`parseRoute(res, date, dest, city)` (`collector/parse.mjs`). The origin is hard-coded one layer up,
in the request path — `o1=${ORIGIN}` at `collector/collect.mjs:445`, where `ORIGIN` comes from the
profile. The parser needs no change; the collector's path builder does.

**Sweeps carry no origin, and coverage is keyed by destination only.** Rows are pushed as
`{ date, dest: route.code }` and the ledger as `state.coverage[s.dest]` (`collect.mjs:542-560`). A
DEST→RDU sweep would therefore write `dest: "RDU"` into every row and `coverage.RDU` once, which the
board would render as an outbound destination called RDU. Carrying rows via `mergeSweeps` with their
real `fetchedAt` does keep their age honest — but only once a row knows which origin it came from.
That field does not exist today. This is the prerequisite, not a detail.

**The budget is not 28 slots with 2 spare.** `SWEEP_MAX_REQUESTS` is in requests, and the plan
divides it by the number of dates: `maxRoutes = floor(budget / dates.length)` (`collect.mjs:399-401`).
At 28 over 2 dates that is exactly 14 routes; reserving 2 requests leaves 13, so an outbound
route-date pair is dropped every tick rather than borrowed from slack. `wholeList` also compares
`requestedBudget >= routePool.length * dates.length`, so the return targets must be subtracted
before that test or the collector will believe it can ask everything.

**The handoff link has no builder.** It is inline in `rowHtml` (`src/render.js:556`):
`o1={ORIGIN}` is filled once per page by `fillOrigin()`. A DEST→RDU link needs the destination as
`o1`, so it has to be built per row; the page token cannot express it.

**The token split holds, with one addition to the matrix.** `GET /api/ingest/targets` gives the
write token a read capability it does not have today. That is acceptable because it returns only
`origin/dest/date` — but the token table in §9 and `docs/security-and-redaction.md` must record it,
and the endpoint must never return `maxPrice` or `preferWindow`.

**Order to build:** (1) give a sweep row an `origin`, and key coverage by origin+dest; (2) subtract
the return targets from the budget before `wholeList` and `maxRoutes`; (3) `trip:rdu` and the
targets route; (4) the planner and the promotion event through the existing `out:` outbox; (5) the
trip card, after B · Thumb.

Your ASK is already satisfied: all four files are in `project/` (`collector/collect.mjs`,
`src/index.js`, `src/watch.mjs`, `src/outbox.mjs`) and indexed in `docs/code-map.md` — nothing needs
sending. Read them with this resolution in hand, because three of the four will change before the
feature works.
