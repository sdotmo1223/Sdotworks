---
id: sw-seen-receipt-breaks-if-query-token-removed
filed: 2026-12-01
kind: correction
area: operations
severity: blocking
confidence: high
invariants: I1, I6
status: accepted
claim: "Removing the ?token= fallback on /api/push/* (§16.8 item 4) will silently break the Service Worker's /api/push/seen canary receipt unless t…"
source: pasted review response
---

# Removing the ?token= fallback on /api/push/* (§16.8 item 4) will silently break the Servi…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Removing the ?token= fallback on /api/push/* (§16.8 item 4) will silently break the Service Worker's /api/push/seen canary receipt unless the Service Worker switches to Authorization: Bearer first.

## EVIDENCE

REVIEW-PACKET.md §17.7 shows appPushPayload in src/watch.mjs builds the Service Worker receipt URL as /api/push/seen?token=${encodeURIComponent(token)}. Deleting searchParams.get('token') from /api/push/* before updating the Service Worker fetch to send an Authorization header will cause every push receipt to 401 and leave the masthead canary permanently unconfirmed.

## CHANGE

Before executing §16.8 item 4, update appPushPayload in src/watch.mjs to omit ?token= from the ack URL (passing /api/push/seen plus the token separately or via SW-stored auth) and update the Service Worker fetch in src/index.js to send Authorization: Bearer , then verify canary receipt on the S23 before removing the ?token= fallback.

## BREAKS

none — prevents a regression in push canary visibility.

## UNKNOWNS

Whether the installed PWA Service Worker currently caches the board token or relies solely on the encrypted push payload's ack URL to authenticate /api/push/seen.

## ASKS

Confirm how the Service Worker in src/index.js authenticates its POST to /api/push/seen.

## Resolution

Accepted, and it is blocking for §16.8 item 4. Your ASK is answered: the Service Worker stores
nothing. `appPushPayload()` puts the whole URL — `/api/push/seen?token=…` — into the encrypted
payload, and the worker script fetches `d.ack + '&at=' + Date.now()` verbatim
(`src/index.js`, the `push` handler). The token exists only inside that decrypted string, so
removing the query fallback on `/api/push/*` would 401 every receipt and freeze the canary at
"waiting". Ordering, cheapest first: (a) exempt `/api/push/seen` from the removal and keep the
query form there; or (b) carry the token as its own payload field and have the worker send
`Authorization: Bearer`, then remove the fallback. Either way the query fallback on that one
route outlives the others, and the deprecation warning currently logged on every receipt is
noise worth removing.
