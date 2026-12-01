---
id: recessive-log-overclaims-shown
filed: 2026-12-01
kind: correction
area: interface
severity: important
confidence: high
invariants: I1
status: done
claim: "The proposed recessive log copy 'delivered · shown' claims device display visibility that an HTTP 201 from the Web Push service cannot prov…"
source: pasted review response
---

# The proposed recessive log copy 'delivered · shown' claims device display visibility that…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

The proposed recessive log copy "delivered · shown" claims device display visibility that an HTTP 201 from the Web Push service cannot prove.

## EVIDENCE

REVIEW-PACKET.md §6.3 explicitly states that a 201 means accepted by the push service, not shown, and that Chrome silently drops undecryptable payloads while Android POST_NOTIFICATION=ignore drops them at the OS layer.

## CHANGE

In the recessive log design (project/docs/ui-review/BLEND.md and src/outbox.mjs), render "accepted (201)" rather than "delivered · shown" unless the Service Worker posts an explicit client receipt beacon after showNotification() resolves.

## BREAKS

none

## UNKNOWNS

Whether the installed PWA's Service Worker currently sends any callback receipt after showNotification().

## ASKS

Confirm whether the Service Worker posts a receipt to the Worker on notification display.

## Resolution

Answered, and superseded by a real defect. The receipt beacon exists: the service worker
POSTs `d.ack` after `showNotification()`, `/api/push/seen` stores it via `recordSeen()`, and
`canaryStateFor()` reads it — so rendering `accepted (201)` would be a regression. What is
broken is that `outboxStatus()` drops `ack` when it copies log entries, so the page can only
ever print `delivered · unconfirmed`. Fix or delete that branch: `REVIEW-PACKET.md` §16.8 item
1, with the four-edit sketch in §17.7.
