---
id: q5-left-vs-sold-out-gap-on-zero-seats
filed: 2026-12-01
kind: answer
area: interface
severity: important
confidence: high
invariants: I1
status: accepted
claim: "Q5: The left-vs-sold-out distinction is sound for departed flights, but calling goWildFareSeatsRemaining === 0 'sold out' still overstates…"
source: pasted review response
---

# Q5: The left-vs-sold-out distinction is sound for departed flights, but calling goWildFar…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Q5: The left-vs-sold-out distinction is sound for departed flights, but calling goWildFareSeatsRemaining === 0 "sold out" still overstates a capacity-controlled fare bucket closure as a full aircraft.

## EVIDENCE

REVIEW-PACKET.md §4.1 states "0 must survive as 'sold out'", while §1 notes GoWild seats are capacity controlled per flight. A zero count means the GoWild allocation is closed, not that the flight is sold out; additionally, §6.1's "gone" event lumps "sold out" and "repriced above $50" together even though the board has the fare to distinguish them.

## CHANGE

In src/render.js and src/board.js, render seats === 0 as "0 GoWild left" (or "GoWild closed"), and split the "gone" event copy into "above $50" vs. "no GoWild seats" when the flight still operates.

## BREAKS

none

## UNKNOWNS

Whether existing tests in test/shapes.mjs or test/updates.mjs assert the literal string "sold out".

## ASKS

none

## Resolution

Accepted, with the contradiction half withdrawn: `left` (a watched departure that flew) and
the seat badge (a row still ahead) are different facts and were never in conflict. The wording
point stands — `seats === 0` means the GoWild bucket is closed — and is tracked as
`REVIEW-PACKET.md` §16.8 item 2, together with the `gone` copy split (`above $50` vs `no GoWild
seats`) that this block adds and the packet did not have.
