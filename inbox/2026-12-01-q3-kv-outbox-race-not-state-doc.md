---
id: q3-kv-outbox-race-not-state-doc
filed: 2026-12-01
kind: answer
area: data
severity: important
confidence: high
invariants: I2
status: done
claim: "Q3: The watch-vs-ingest race on state:rdu is already eliminated by separate keys, but o: has a real read-modify-write race between ingest e…"
source: pasted review response
---

# Q3: The watch-vs-ingest race on state:rdu is already eliminated by separate keys, but o:…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Q3: The watch-vs-ingest race on state:rdu is already eliminated by separate keys, but o: has a real read-modify-write race between ingest enqueueing and scheduled outbox sweeps.

## EVIDENCE

REVIEW-PACKET.md §4.2 confirms watches live in w:: and the outbox lives in o:, so phone watch writes never touch state:rdu and a single-concurrency sweep.yml makes state:rdu effectively single-writer. However, /api/ingest (via ctx.waitUntil) and scheduled() (running sweepOutbox) both read-modify-write the single o: array; under KV's last-write-wins and ~60 s eventual consistency, a retry update can overwrite a newly enqueued alert.

## CHANGE

Split o: into per-event keys o:: with KV expirationTtl on DEAD tombstones, and have sweepOutbox enumerate via KV list({ prefix: 'o:rdu:' }) so enqueue and retry never contend on the same key.

## BREAKS

none

## UNKNOWNS

Exact KV write volume of sweepOutbox on a busy alert day and whether ctx.waitUntil or scheduled() currently drives retries in src/outbox.mjs.

## ASKS

Paste src/outbox.mjs or confirm whether sweepOutbox runs inside scheduled() as well as /api/ingest.

## Resolution

Half right, checked against the source, so answered rather than accepted as written. The
outbox key is `out:rdu`, not `o:rdu` (`outboxKey`, `src/outbox.mjs`). `scheduled()` does **not**
call `sweepOutbox` — it runs `maybeDispatch` and `runPolicy`, and `runPolicy` only *reads*
`outboxStatus` — so the clobber needs two overlapping ingest requests. The watch record
(`w:rdu:<DEST>`) is the one with two writers. Per-event keys are still worth building as
hardening, and are tracked as `REVIEW-PACKET.md` §16.8 item 6. Full correction in §16.3.
