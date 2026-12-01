---
id: query-string-token-still-in-docs
filed: 2026-12-01
kind: correction
area: docs
severity: important
confidence: high
invariants: I6
status: done
claim: "Live docs and runbooks still pass credentials via ?token= query strings despite the packet stating query-string tokens were banned and repl…"
source: pasted review response
---

# Live docs and runbooks still pass credentials via ?token= query strings despite the packe…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Live docs and runbooks still pass credentials via ?token= query strings despite the packet stating query-string tokens were banned and replaced.

## EVIDENCE

REVIEW-PACKET.md §5 states "The token is in the path, never a query string... An early version used ?token=; it was replaced." However, REVIEW-PACKET.md §3 shows "GET /api/dispatch?token=...", and Operations lists ?token=... in Steps 1, 2, 3, 5, and 6 of "Verifying a deployment" plus the external nudge section.

## CHANGE

Verify src/index.js rejects ?token= on all API routes (accepting only Authorization: Bearer or /s/), then update REVIEW-PACKET.md §3, docs/architecture.md, and docs/operations.md to use header-based auth examples.

## BREAKS

none

## UNKNOWNS

Whether src/index.js still accepts ?token= for backwards compatibility on /api/dispatch, /api/ingest, /api/board, and /api/push/test.

## ASKS

Confirm whether src/index.js currently parses url.searchParams.get('token').

## Resolution

Docs corrected in this round, but the claim as worded overstated the code. The Worker rejects
`?token=` on **both** ingest methods (`handleIngest` reads only the bearer header) and still
**accepts** it on `/api/board`, `/api/push/*`, `/api/dispatch` and `/api/watch`, adding
`Deprecation: true` and `Warning: 299`. So "verify it rejects everywhere" is the wrong target:
the two runbook steps that actually failed were the ingest ones, now written with headers.
Removing the compatibility path is `REVIEW-PACKET.md` §16.8 item 4; the precise shape is in
§16.2.
