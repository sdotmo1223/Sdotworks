---
id: partial-schema-drift-bypasses-classify-failure
filed: 2026-12-01
kind: correction
area: collection
severity: important
confidence: high
invariants: I1, I2
status: accepted
claim: "classifyFailure only detects total parse failure, so a partial Frontier schema change (e.g., renaming goWildFareSeatsRemaining or duration)…"
source: pasted review response
---

# classifyFailure only detects total parse failure, so a partial Frontier schema change (e.…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

classifyFailure only detects total parse failure, so a partial Frontier schema change (e.g., renaming goWildFareSeatsRemaining or duration) will silently blank seat counts or +1 flags without setting lastError.

## EVIDENCE

REVIEW-PACKET.md §12 item 9 and Data §6 state that classifyFailure trips when "nothing parsed" and nothing detects schema drift proactively. If goWildFare continues parsing while secondary fields rename, sweeps succeed and overwrite the board with silently degraded rows.

## CHANGE

In collector/parse.mjs, emit a lightweight parseWarnings counter per sweep (e.g., durationParseFailures > 0, or 100% null seats across >= 3 consecutive sweeps with > 5 rows) and surface it in lastAttempt so the board warns on partial schema drift without discarding valid fares.

## BREAKS

none

## UNKNOWNS

Exact fields currently returned by parse.mjs and whether durationMinutes() returns null or 0 on an unparseable string.

## ASKS

Paste collector/parse.mjs to confirm how malformed duration and seat strings are currently handled.

## Resolution

Accepted. One correction: a renamed seat field does not blank silently — `normalizeSeats`
returns `null` and the page prints `seats n/a` — but `n/a` on every row for three consecutive
sweeps is a schema change nobody is told about, which is the gap. The `parseWarnings` shape
here is better than the packet's prose version and is tracked as `REVIEW-PACKET.md` §16.8 item
5. `classifyFailure` and `normalizeSeats` are reproduced in §16.7 and §17.4.
