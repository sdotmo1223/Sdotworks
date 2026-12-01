---
id: r2-ack-device-level-only-delete-shown-branch
filed: 2026-12-01
kind: answer
area: interface
severity: important
confidence: high
invariants: I1
status: accepted
claim: "Delete the unreachable per-event shown branch in the updates log and report push confirmation strictly at the device level via the masthead…"
source: pasted review response
---

# Delete the unreachable per-event shown branch in the updates log and report push confirma…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Delete the unreachable per-event shown branch in the updates log and report push confirmation strictly at the device level via the masthead canary.

## EVIDENCE

The four-edit sketch in REVIEW-PACKET.md §17.7 stores a single { at, ev } object in SEEN_KEY, so whenever two alerts fire in one sweep, the second receipt overwrites the first and reverts the earlier log entry from shown back to unconfirmed. Fixing that overwrite would require either a multi-key seen map or writing back into out:rdu (adding a second writer to the outbox), whereas device-level confirmation in the masthead canary is already live, smaller, and cannot lie about a specific event.

## CHANGE

In src/render.js (lines 312-325), remove the unreachable e.ack === 'shown' branch so sent entries render delivered (or delivered · accepted) consistently, keep the masthead canary as the single device-confirmation indicator, and update test/channel.mjs to match the simplified closed label set.

## BREAKS

none

## UNKNOWNS

Whether any test outside test/channel.mjs asserts the literal string "delivered · shown".

## ASKS

none

## Resolution

Accepted on the decision, corrected on the label. The overwrite is real: `SEEN_KEY` holds one
`{ at, ev }`, so the second receipt in a sweep replaces the first — the sketch in §17.7 is
withdrawn. Your UNKNOWN is answered: **two** tests assert the string, `test/channel.mjs:138` and
`test/updates.mjs:62`, with fixtures at `channel.mjs:129`, `updates.mjs:36` and `reel.mjs:55-56`,
and it is described in `project/docs/ui-review/BRIEF.md:90,216` and `docs/design-and-ui.md:117`.
But do not render a bare `delivered`: that is the exact claim §6.3 forbids (a 201 is acceptance).
Delete the `shown` branch and keep the qualifier constant — `delivered · unconfirmed` for every
sent entry — so the masthead canary remains the only confirmation, and the log never overclaims.
