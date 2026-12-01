---
id: q7-recessive-log-coalescing-preserve-worst-state
filed: 2026-12-01
kind: answer
area: design
severity: nice-to-have
confidence: high
invariants: I1
status: rejected
claim: "Q7: Group the recessive log by (dest, kind, date) rather than (dest, kind, state) so a failing delivery and an earlier success for the same…"
source: pasted review response
---

# Q7: Group the recessive log by (dest, kind, date) rather than (dest, kind, state) so a fa…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Q7: Group the recessive log by (dest, kind, date) rather than (dest, kind, state) so a failing delivery and an earlier success for the same route collapse into one row anchored on the worst state.

## EVIDENCE

Grouping by dest+kind+state splits a route that succeeded twice and then went DEAD into two separate rows, diluting the failure signal. Grouping by (dest, kind, date) with {dest, kind, date, n, firstAt, lastAt, worstState, failCount, reasons[]} surfaces the worst state on the summary line while keeping individual entries in an expandable element so DOM assertions still see every state.

## CHANGE

Implement coalescing in src/outbox.mjs keyed by ${dest}|${kind}|${date} with severity ordering DEAD > retrying > accepted, and render each group as a native row in src/render.js.

## BREAKS

none

## UNKNOWNS

Whether existing test/updates.mjs assertions expect flat list items outside a wrapper.

## ASKS

none

## Resolution

Withdrawn by the reviewer's own round-two answer (`r2-q7-keep-state-in-key-pin-failures`):
dropping `state` from the key would hide an earlier success behind a worst-state summary, and
would need a compound label the closed vocabulary test forbids. The useful half survives as a
**sort** — `dead > retrying > expired > delivered` within each day — with the grouping key
unchanged. Tracked against `r2-q7`, not this item.
