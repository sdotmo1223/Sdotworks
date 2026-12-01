# Return-leg tracking, reviewed against the collector

*2026-12-01. The proposal (`inbox/2026-12-01-return-trip-watch-and-fallback-ladder.md`) is a good
idea with three assumptions the code does not currently support. Nothing was implemented; the tree
was clean when this was written.*

The core claim holds and is worth stating plainly: one request per `DEST → RDU` **date** returns
every flight that day, so a full fallback ladder is one request and a backup date is two. At 28
requests a tick that is affordable — the question is only what it displaces.

## 1. Answers to the two UNKNOWNS

**Is the parser origin-specific?** No. `parseRoute(res, date, dest, city)` takes no origin and
`collector/parse.mjs` contains no `RDU` string. The origin lives in the request URL:
`o1=${ORIGIN}` at `collector/collect.mjs:445`.

**Does merging a return sweep pollute the board?** Today, yes, twice. A sweep row is
`{ date, dest, ok, flights }` (`collect.mjs:452+`) and the ledger is `state.coverage[s.dest]`
(`:542-560`). A `DEST → RDU` query records `dest: "RDU"`, and the board groups and labels rows by
`dest`, so every return leg would appear as an outbound destination called RDU — and all origins
would share one `coverage.RDU` entry, so the freshness line for that key would be whichever origin
answered last. `mergeSweeps` preserves `fetchedAt` correctly, which is necessary but not
sufficient: the row has no origin to preserve it *for*.

**Prerequisite:** add `origin` to the sweep row and key coverage by origin+dest (or give return
legs their own namespace). Everything else in the proposal rests on this.

## 2. The budget arithmetic is off by one route, every tick

`SWEEP_MAX_REQUESTS` is requests, not routes. The planner divides:

```js
const maxRoutes = Math.max(1, Math.floor(budget / dates.length));   // collect.mjs:399-401
```

28 requests over 2 dates is 14 routes — the whole list, with nothing spare. Reserving 2 requests
drops a route from the outbound sweep on every tick, so the "borrowed" slots are not slack; they
are the outbound board's coverage. That may still be the right trade, but it should be chosen as
one, and the copy that promises "every route re-checked within the hour" has to change with it.

There is a second edge: `wholeList` is `requestedBudget >= routePool.length * dates.length`
(`:384`). If return targets are added after that test, the collector will conclude it can ask
everything and the burst grows past the cap. Subtract first.

## 3. The handoff link cannot use the page token

```js
href="https://booking.flyfrontier.com/Flight/InternalSelect?o1={ORIGIN}&d1=..."
```

`render.js:556`, filled once per page by `fillOrigin()`. A return-leg link needs the *destination*
as `o1` and RDU as `d1`, so it has to be built per row. Small, but it means the trip card cannot
reuse the existing row markup unchanged.

## 4. What holds without change

- **`trip:rdu` as its own key.** Yes — `handleIngest` writes `state` / `state:<profile>` only, and
  the outbox already lives under `out:`. A separate key is the whole point.
- **The token split.** The collector never reads watches today, and a targets endpoint returning
  `[{ origin, dest, date }]` keeps that true. It does give the write token a read capability, so
  §9's table and `docs/security-and-redaction.md` need the row.
- **Promotion through `out:`.** The retry ladder, the `announced` dedupe and the device-level ack
  already exist; a promoted fallback is another event kind, not another delivery path.

## 5. What is not answered by the proposal

- **Expiry needs a clock that reads trips.** `scheduled()` runs briefing, probe, health and
  dispatch; it does not evaluate watches, so "expire after the last fallback date" needs either a
  new sweep in `scheduled()` or a lazy check on read.
- **"GoWild window opens Wed 00:01 ET"** is a claim about Frontier's release behaviour. `timing.mjs`
  measures release hour from history with `MIN_SAMPLES = 10`; a specific time should come from that
  measurement or be labelled as typical, not promised.
- **Two active trips** is a policy with no data behind it yet. One is enough to prove the loop.

## 6. Order

1. `origin` on the row, coverage keyed by it.
2. Budget: subtract targets before `wholeList` and `maxRoutes`.
3. `trip:rdu` + `GET /api/ingest/targets`.
4. Planner + promotion event.
5. The trip card — after B · Thumb, since it sits above the date chips.

The first two are worth doing even if the rest is never built: they are the difference between a
collector that can ask a second question and one that can only ask its own.
