---
id: q4-unlabelled-leave-by-claim
filed: 2026-12-01
kind: answer
area: interface
severity: important
confidence: high
invariants: I1
status: accepted
claim: "Q4: Rendering a bare 'leave by HH:MM' on every row implies live traffic, origin distance, and TSA wait knowledge that the data does not hav…"
source: pasted review response
---

# Q4: Rendering a bare 'leave by HH:MM' on every row implies live traffic, origin distance,…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Q4: Rendering a bare "leave by HH:MM" on every row implies live traffic, origin distance, and TSA wait knowledge that the data does not have.

## EVIDENCE

Design docs show "leave by 05:10" on the row anatomy while REVIEW-PACKET.md §13.D lists a real-drive-time leave-by estimator as unbuilt. A fixed subtraction from departure time is silently wrong during RDU's 06:00-07:00 peak bank or when the traveller is 10 minutes away with PreCheck.

## CHANGE

In src/render.js, relabel the static offset explicitly (e.g., "-80m buffer: 05:10") or remove it until user-configured buffer or real drive-time data exists; reconcile REVIEW-PACKET.md §9.1 with §13.D.

## BREAKS

none

## UNKNOWNS

Exact minute offset currently hardcoded in src/render.js for the leave-by calculation.

## ASKS

Confirm whether leave-by is already shipped in src/render.js and what fixed offset it uses.

## Resolution

Confirmed shipped, and the ASK is answered: the offset is `AIRPORT_BUFFER_MIN = 120`
(`project/src/board.js:29`), rendered at `project/src/render.js:544` — not 80 minutes.
The wording problem is accepted: a fixed subtraction must not read as a live-traffic
instruction. Tracked as `REVIEW-PACKET.md` §16.8 item 3 (`−120m: 05:10`, or a user-set buffer).
`docs/questions-for-review.md` §5 no longer lists it as unbuilt; §13.D's real-drive-time
version is still the unbuilt one.
