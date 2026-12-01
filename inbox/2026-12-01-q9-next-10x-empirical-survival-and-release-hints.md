---
id: q9-next-10x-empirical-survival-and-release-hints
filed: 2026-12-01
kind: idea
area: data
severity: important
confidence: high
invariants: I1, I3, I4
status: accepted
claim: "Q9: Compute per-(dest, weekday) median fare-survival duration and typical release hour from the existing history and fares ledgers to answe…"
source: pasted review response
---

# Q9: Compute per-(dest, weekday) median fare-survival duration and typical release hour fr…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Q9: Compute per-(dest, weekday) median fare-survival duration and typical release hour from the existing history and fares ledgers to answer "act now vs. wait" at zero extra requests and $0 cost.

## EVIDENCE

The board already answers "what is open right now" and already collects firstSeen, history, and fares on every sweep. For a GoWild traveller, the highest-leverage unanswered question is whether an open $15.41 seat typically survives 30 minutes or 6 hours, and when a currently closed route usually opens—computable offline with zero new Frontier requests and gated by the existing MIN_SAMPLES = 10 honesty rule.

## CHANGE

Add a standalone script tools/backtest-survival.mjs (~40 lines) that reads a real state:rdu snapshot, computes median survival minutes and typical firstSeen hour (ET) per (dest, weekday) where n >= 10, and evaluates hit rate against the last 14 days of history before adding any UI line.

## BREAKS

none

## UNKNOWNS

Whether the current history cap (HISTORY_CAP) retains enough transitions per (dest, weekday) to reach MIN_SAMPLES = 10 on quieter RDU routes.

## ASKS

What is the current value of HISTORY_CAP and how many transitions per route are in the live state:rdu snapshot?

## Resolution

Accepted; ASK answered: `HISTORY_CAP = 4000` (`project/src/history.js:6`). Per-route
transition counts live only in the production snapshot, which is not in this copy. The inputs
already exist (`REVIEW-PACKET.md` §16.6): `state.firstSeen` (800 keys), `state.fares`,
`state.history`, and `src/timing.mjs` already prints release windows under `MIN_SAMPLES = 10`
— so the backtest is a report over one snapshot, not a new collection path. Survival is the
genuinely new statistic; `firstSeen` and `history` are not currently joined.
