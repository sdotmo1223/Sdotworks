---
id: reject-d1-migration-unless-write-cap-hit
filed: 2026-12-01
kind: rejected
area: data
severity: note
confidence: high
invariants: unspecified
status: done
claim: "Migrating state:rdu from KV to Cloudflare D1 is rejected at one user because it adds SQLite schema migrations and a new operational surface…"
source: pasted review response
---

# Migrating state:rdu from KV to Cloudflare D1 is rejected at one user because it adds SQLi…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Migrating state:rdu from KV to Cloudflare D1 is rejected at one user because it adds SQLite schema migrations and a new operational surface without solving a problem KV cannot fix with per-event outbox keys.

## EVIDENCE

KV free tier provides 100,000 reads/day and 1,000 writes/day; digest-gated sweeps use ~96 writes/day (~10% of cap). Splitting o: into per-event keys removes the only real write race without changing storage engines.

## CHANGE

Keep KV as the sole store; revisit D1 only if daily KV writes consistently exceed 700/day or multi-user support is added.

## BREAKS

none

## UNKNOWNS

Current peak daily KV write count during high-churn days (e.g., holiday fare flips).

## ASKS

none

## Resolution

Recorded as a rejected direction, which is what the KIND is for — it should stop this coming
back as a fresh idea. Two corrections for the record: the outbox prefix is `out:`, and the
~96 writes/day figure is the digest-gated floor, not the ceiling (a churny day also writes
`history` rows). The revisit trigger stands: ~700 KV writes/day, or a second user.
