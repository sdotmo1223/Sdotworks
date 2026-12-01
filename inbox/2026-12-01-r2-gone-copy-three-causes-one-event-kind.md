---
id: r2-gone-copy-three-causes-one-event-kind
filed: 2026-12-01
kind: answer
area: interface
severity: nice-to-have
confidence: high
invariants: I1
status: accepted
claim: "Do not add a new event kind for cancelled operating days; keep gone as a single event with a three-way cause suffix: above $50, no GoWild s…"
source: pasted review response
---

# Do not add a new event kind for cancelled operating days; keep gone as a single event wit…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Do not add a new event kind for cancelled operating days; keep gone as a single event with a three-way cause suffix: above $50, no GoWild seats, or no flights operating.

## EVIDENCE

Adding a sixth event kind duplicates the existing no-flights board state and expands the alert vocabulary users and tests must track. Distinguishing the cause inside gone preserves the closed 5-event set (opened, gone, left, cheaper, soon) while preventing the board from saying "no GoWild seats" when Frontier actually returned flights: [] for that date.

## CHANGE

In src/watch.mjs and src/render.js, attach a cause field ('above-ceiling' | 'no-gowild' | 'no-flights') to gone events and render it as "above $50", "no GoWild seats", or "no flights operating" in the notification and log copy.

## BREAKS

none

## UNKNOWNS

Whether evaluateWatches() currently receives the per-route non-operating status (flights: []) from the snapshot or only filtered fare rows.

## ASKS

Confirm whether evaluateWatches() in src/watch.mjs has access to the route's operating-day status when building a gone event.

## Resolution

Accepted — one event, three causes. Your ASK is answered, and it is the catch: `observe()` does
**not** have the operating-day status. It builds `rows` from `view.dates[].rows` (already
filtered to GoWild fares at or below the ceiling) and reads only `state.coverage[dest].lastOkAt`
for age; it never touches `state.sweeps`. So none of the three causes is distinguishable today —
not even "above $50", because the over-ceiling fare was filtered before the watch ever saw it.
The change therefore needs a new observation field sourced from `state.sweeps` for (date, dest):
`operating` (did the sweep return a journeys array), `flights` (count), `minFare`. `planWatch` can
then attach the cause when `before > 0 && after === 0`.
