---
id: r2-is-degraded-grace-window-not-recovery
filed: 2026-12-01
kind: answer
area: operations
severity: important
confidence: high
invariants: I1
status: accepted
claim: "A workflow_dispatch should grant a fixed 15-minute grace window anchored on the first unanswered dispatch rather than counting as recovery,…"
source: pasted review response
---

# A workflow_dispatch should grant a fixed 15-minute grace window anchored on the first una…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

A workflow_dispatch should grant a fixed 15-minute grace window anchored on the first unanswered dispatch rather than counting as recovery, requiring zero GitHub API polling or extra PAT scopes.

## EVIDENCE

REVIEW-PACKET.md §16.4 notes that isDegraded currently treats a recent dispatch as recovery, so a disabled workflow or bad ref that accepts 204 but never runs looks healthy forever. Because maybeDispatch fires on a 10-minute cooldown, checking only (now - lastDispatch) would reset a 15-minute window indefinitely; persisting firstUnansweredAt inside the existing dispatch:last KV value (set on dispatch when lastSuccess < dispatch, cleared when lastSuccess advances) detects a non-starting run after 15 minutes with zero new requests or secrets.

## CHANGE

In src/dispatch.mjs, store firstUnansweredAt alongside lastDispatch in dispatch:last when lastSuccess <= lastDispatch, and clear it when lastSuccess > lastDispatch; in src/health.mjs, make isDegraded return true when (now - lastSuccess >= 90 min) and (!firstUnansweredAt || now - firstUnansweredAt >= 15 min), then update test/health.mjs to assert that an unanswered dispatch degrades after 15 minutes.

## BREAKS

none — aligns src/health.mjs with its own header comment.

## UNKNOWNS

Worst-case wall time from workflow_dispatch 204 to /api/ingest completion on a 28-request RDU sweep (if >12 min, raise the grace window from 15 to 20 minutes).

## ASKS

Confirm the p95 wall-clock duration of a 28-request sweep from dispatch to /api/ingest.

## Resolution

Accepted, with a migration the sketch does not mention: `dispatch:last` is a **bare string** today
(`String(now)` in `src/dispatch.mjs:75`), read by `Number()` in two places — the cooldown at
`dispatch.mjs:37` and the health signal at `policy.mjs:104` — and asserted literally in
`test/dispatch.mjs:78`. Storing `{ at, firstUnansweredAt }` requires changing all three readers
and that test in the same commit, or the cooldown silently stops working (`Number("{...}")` is
`NaN`, so every tick would dispatch). On the ASK: no p95 exists; a 28-request sweep measures
~2m05s, so 15 minutes is generous — but the workflow's `concurrency` group can queue a run
behind another, so 20 is the safer window if the queue is ever non-empty.
