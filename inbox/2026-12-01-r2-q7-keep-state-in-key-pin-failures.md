---
id: r2-q7-keep-state-in-key-pin-failures
filed: 2026-12-01
kind: answer
area: design
severity: important
confidence: high
invariants: I1
status: accepted
claim: "Keep day|dest|kind|state as the grouping key so the archive trail stays self-proving, and sort dead and retrying groups above delivered gro…"
source: pasted review response
---

# Keep day|dest|kind|state as the grouping key so the archive trail stays self-proving, and…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Keep day|dest|kind|state as the grouping key so the archive trail stays self-proving, and sort dead and retrying groups above delivered groups within each day.

## EVIDENCE

REVIEW-PACKET.md §16.5 confirms render.js already groups by day|dest|kind|state, and Exhibit E (test/channel.mjs) asserts a closed single-state vocabulary per .evstate label. Dropping state from the key would hide earlier successful deliveries behind a single worst-state summary or force a new compound label that violates test/channel.mjs.

## CHANGE

In src/render.js (lines 295-330), keep the day|dest|kind|state grouping key unchanged and add a deterministic sort comparator ordering state priority dead > retrying > expired > delivered before slicing active vs. archived groups.

## BREAKS

none

## UNKNOWNS

Whether the 4-active-group cap in render.js could still push a delivered group into archive when multiple routes fail on the same day.

## ASKS

none

## Resolution

Accepted, and it settles the earlier `q7` in the opposite direction: the key keeps `state`, so a
success and a DEAD entry for the same route that day stay two lines. The sort is the part that
is missing — groups are currently ordered by the outbox's recency (`outboxStatus` sorts
`createdAt` descending), so a failure can sit below three delivered lines. Ordering
`dead > retrying > expired > delivered` inside each day is the fix. On the UNKNOWN: yes, with
four active slots a delivered group can still be archived once failures fill them — that is the
intended failure mode, and the "Older updates" count already states what moved.
