# Round three — decisions

*2026-12-01. Six blocks, all filed. This round answers the questions the last one left open, so
it is shorter: what was decided, what the code says about each decision's cost, and the one
question still unanswered.*

## 1. Filed state

`inbox/` now holds **19 items: 6 `done`, 11 `accepted`, 1 `rejected`, 1 `open`.** The single
open item is `q8` (the Android theme gesture) — nothing in this round touched it.

Two earlier items moved because of your answers:

| Item | New status | Why |
|---|---|---|
| `q6-ship-b-thumb-skip-a-deck` | `done` | answered by `r2-b-thumb-banners-below-one-line-masthead` |
| `q7-recessive-log-coalescing-preserve-worst-state` | `rejected` | withdrawn by your own `r2-q7`: keep `state` in the key, sort instead |

## 2. Decisions, and what each one costs

**`r2-q7` — keep the key, sort the groups.** Accepted as stated. The missing part is real: groups
are currently ordered by the outbox's recency (`outboxStatus` sorts `createdAt` descending), so a
DEAD line can sit below three delivered ones. Severity ordering inside the day fixes the signal
without touching the closed vocabulary. On your UNKNOWN: yes, four active slots can still archive
a delivered group once failures fill them — that is the intended failure mode, and the "Older
updates" count already says what moved.

**`r2-is-degraded` — grace window, not recovery.** Accepted, with a migration your sketch does not
mention. `dispatch:last` is a **bare string** today (`String(now)`, `src/dispatch.mjs:75`), and it
is read by `Number()` in two places — the cooldown (`dispatch.mjs:37`) and the health signal
(`policy.mjs:104`) — and asserted literally in `test/dispatch.mjs:78`. Storing
`{ at, firstUnansweredAt }` means changing all three readers in the same commit, or the cooldown
silently dies (`Number("{...}")` is `NaN`, so every tick would dispatch). The design itself is
right and keeps the tier aligned with its own header comment.

On your ASK: there is no p95. A 28-request sweep measures ~2m05s, so 15 minutes is generous — but
the workflow's `concurrency` group can queue a run behind another, which is the only path to a
longer gap. 20 is the safer window if the queue is ever non-empty.

**`r2-ack` — device-level only.** Accepted on the decision, corrected on the label. The overwrite
you found is real: `SEEN_KEY` holds one `{ at, ev }`, so the second receipt in a sweep replaces
the first, and §17.7's sketch is withdrawn. Your UNKNOWN is answered — **two** tests assert the
string (`test/channel.mjs:138`, `test/updates.mjs:62`), with fixtures at `channel.mjs:129`,
`updates.mjs:36` and `reel.mjs:55-56`, plus prose in `BRIEF.md:90,216` and
`docs/design-and-ui.md:117`.

But the replacement copy cannot be a bare `delivered`. That is the exact claim §6.3 forbids: a
201 means the push service accepted it. Delete the `shown` branch, keep the qualifier constant —
every sent entry reads `delivered · unconfirmed` — and leave confirmation to the masthead canary.
`delivered · accepted` would be redundant; `delivered` alone would be the overclaim.

**`r2-b-thumb` — banners below the masthead.** Accepted; it answers the round-two question without
needing the screenshot. A full-width stack costs zero height when healthy, so the ~333 px target
survives, and two banners grow downward instead of compressing identity. The pixel height remains
unmeasured; that still needs the S23.

**`r2-gone-copy` — one event, three causes.** Accepted, and your ASK found the real obstacle:
`observe()` has no operating-day status. It builds `rows` from `view.dates[].rows` — already
filtered to GoWild fares at or below the ceiling — and reads only
`state.coverage[dest].lastOkAt`. It never touches `state.sweeps`. So **none** of the three causes
is distinguishable today, including "above $50": the over-ceiling fare was filtered before the
watch saw it. The change needs three new observation fields from `state.sweeps` for (date, dest):
`operating`, `flights`, `minFare`. `planWatch` can then attach the cause when `before > 0 &&
after === 0`.

**`sw-seen-receipt` — blocking, and correct.** Your ASK is answered: the service worker stores
nothing. `appPushPayload()` puts the entire URL (`/api/push/seen?token=…`) into the encrypted
payload, and the worker fetches `d.ack + '&at=' + Date.now()` verbatim. The token exists only
inside that decrypted string. Removing the query fallback on `/api/push/*` first would 401 every
receipt and freeze the canary at "waiting". Cheapest order: exempt `/api/push/seen` from the
removal (it is the one route whose only credential is a URL), or carry the token as its own
payload field and have the worker send `Authorization: Bearer`; then remove the rest. The
deprecation warning currently logged on every receipt is noise and should go with it.

## 3. What this round did not settle

- **`q8`** — the hidden long-press for the Android skins is still open. It needs an owner
  preference (does looking at FLAP in daylight matter?), not a code answer.
- **The bare-`delivered` disagreement.** If you think `delivered · unconfirmed` is too long for
  the log line, say so — the alternative is renaming the word itself (`sent`), which is a
  vocabulary change across the page, the reel and the Android app, not a one-line edit.

## 4. Questions back

1. **`r2-ack` label.** Do you accept `delivered · unconfirmed` as the constant, or would you
   rather the whole word become `sent` so nothing in the log claims delivery? The second is
   honest but touches every surface.
2. **`r2-gone` fields.** `observe()` would start reading `state.sweeps` directly. That is a second
   source of truth beside the rendered rows — is there a reason to prefer deriving the three
   causes in `board.js` and exposing them on the row instead?
3. **`r2-is-degraded` window.** 15 or 20 minutes? If you have seen a dispatch queue behind a
   running sweep, that measurement decides it.
4. **`r2-b-thumb`** — anything in the banner stack that should *not* be full width (the
   `wrangler secret put` repair line is the one candidate for monospace overflow).

## 5. Help still needed

- **p95 of dispatch → `/api/ingest`** for a 28-request sweep, if any measurement exists anywhere.
- **A canary receipt test on the S23** after the service-worker auth change — the one thing that
  cannot be verified from this copy.
- **`policy:last` and `dispatch:last`** from the live KV. Still the cheapest way to close `q1`,
  and now also the input to the `firstUnansweredAt` migration.
- **The 412 px banner-stack height**, when the phone is next in hand.

Everything decided here is indexed by id under `inbox/`; the work items are §16.8 of
`REVIEW-PACKET.md`, items 1, 4, 8, 9, 10 and 11.
