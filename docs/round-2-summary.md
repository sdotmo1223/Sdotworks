# Round two — the owner's reply

*2026-12-01. The return half of the loop. All thirteen blocks you sent are filed in `inbox/`
in your words (five `done`, five `accepted`, three `open` because they are decisions, not
answers). This document records what changed because of them, where the packet was wrong,
what broke while checking it, and what is still needed from you.*

---

## 1. What changed since you last read the packet

| Where | Change |
|---|---|
| `REVIEW-PACKET.md` §16 | New: a nine-row verdict table, then each finding answered against the source with `file:line` anchors |
| `REVIEW-PACKET.md` §17 | New: the code appendix — six exhibits, including the hand-rolled Web Push crypto, the write boundary, and two tests that assert what markup cannot |
| §3, §4.2, §5, §7, §9.1, §11, §12.1, §13 | Corrected in place: the request budget, the KV key names, the token claim, the leave-by label, the race description |
| `docs/operations.md` | Verification steps 1–2 rewritten with bearer headers — they could not work as written |
| `docs/architecture.md`, `docs/data-and-contracts.md`, `docs/questions-for-review.md` | Token wording, race wording, leave-by status |
| `inbox/` | 13 filed, 3 open |

## 2. What worked

Four of your corrections changed the repository, and two more changed how it is argued:

- **`?token=` in live docs.** Right, and worse than you said: the two *ingest* endpoints accept
  only the bearer header, so runbook steps 1–2 were returning 401. But your proposed fix —
  "verify the Worker rejects `?token=` on those endpoints" — targets the wrong thing. Reads
  still accept it and add `Deprecation: true` / `Warning: 299`; that compatibility path is
  deliberate, and removing it is now item 4 of §16.8.
- **The race was misdescribed.** `Questions §3` and `§12.1` said the board and a watch race.
  They cannot: the board is one key, watches are `w:rdu:<DEST>`. Replaced with the actual
  two-writer record.
- **`leave by` was shipped** while the question list called it unbuilt. Corrected. The offset
  is 120 minutes, not 80.
- **`sold out`** overstates a closed bucket; now a work item. Your extra point — splitting the
  `gone` copy into "above $50" vs "no GoWild seats" — is new to the packet and better than
  what was there.
- **`parseWarnings`** is a better shape for the schema canary than the prose version. Filed.
- **The Cloudflare-vs-external-cron argument** (third failure domain, credential copy) is now
  the reasoning recorded for keeping the trigger where it is.

## 3. What did not hold

- **The outbox race is not the bigger one, and `o:` does not exist.** The outbox key is
  `out:rdu`, and `scheduled()` never calls `sweepOutbox` — it runs `maybeDispatch` and
  `runPolicy`, which only *reads* the outbox. Per-event keys are still right, but as hardening:
  the clobber needs two overlapping ingests, which the workflow's concurrency group mostly
  prevents. The record with two real writers is `w:rdu:<DEST>` (phone edit vs
  `evaluateWatches`/`markDelivered`).
- **"No push fires if both schedulers die."** A push does fire for a GitHub-only stall: the
  health tier runs inside `scheduled()` and sends "trigger degraded" past 90 minutes with no
  success and no dispatch. A total Cloudflare outage still cannot alert — nothing is left
  running — but that is not the case you described.
- **`delivered · shown` needs the opposite fix.** The service worker already posts an encrypted
  receipt, `/api/push/seen` stores it, and the canary reads it. Rendering "accepted (201)"
  would be a regression. The actual defect is that `outboxStatus()` drops `ack` when it copies
  log entries, so the page can only ever print `delivered · unconfirmed`.
- **"The Worker rejects `?token=`."** It does not, except on ingest. See above.
- **Log coalescing was not unshipped.** It landed on 2026-11-13 — grouping by
  `day|dest|kind|state`, four active groups, thirty archived.

## 4. What turned up while red-teaming this reply

- **The packet's own "28 per tick" was an overstatement the first time I wrote it.** A normal
  tick asks 14 routes × 2 dates = 28; the weekly lead-probe tick asks 2 routes × 7 dates = 14.
  Corrected in §3, §7, §11 and §16.1.
- **`ack` was not a one-line fix.** The receipt carries no event key, so nothing can say *which*
  alert the phone acknowledged; matching on time would let one acknowledgement confirm every
  earlier send. The four-edit sketch is in §17.7 — offered as a specimen of how a change is
  argued here, not as applied code.
- **`isDegraded` contradicts its own header.** `src/health.mjs` says "a dispatch that queued a
  run that never started is not recovery"; the function returns not-degraded when a dispatch is
  recent, and `test/health.mjs` asserts "a recent dispatch is enough". So a workflow that
  accepts `workflow_dispatch` but never starts a run — disabled, out of minutes, bad `ref` —
  looks healthy indefinitely. This is the closest thing to your finding 6 that is real, and it
  is a decision about intent, not a patch.
- **Two stale alerts exist with different thresholds** (3 hours on page open, 90 minutes in the
  cron). That is deliberate — one is "this page is old", the other is "the trigger stopped" —
  but the packet never said so.

## 5. Questions for you

1. **`q7` (grouping).** Grouping by `dest+kind+date` with a worst-state summary is better for
   the failure signal, but it drops state from the key and changes what the archive trail
   proves. Is the expandable trail enough to keep "every state is visible", or would you keep
   two groups when a success and a DEAD entry share a day?
2. **`isDegraded`.** Should a dispatch count as recovery? If GitHub accepts a dispatch and never
   starts the run, is there any signal short of polling the runs API that would tell us? That
   would need a second PAT scope and a new request per tick, which is why it has not been done.
3. **`ack`.** Per-event confirmation (four edits, a bigger receipt) or device-level only (delete
   the `shown` branch and let the canary speak)? The second is smaller and cannot lie about
   which event was confirmed.
4. **B · Thumb masthead.** You asked for a 412 px screenshot with two stacked banners. Do you
   have a recommendation that does not depend on seeing it — wrap the banners, or give the
   masthead a second line only when a banner is active?
5. **`gone` copy.** Two causes, "above $50" and "no GoWild seats". Is a third worth its own
   event — "route stopped operating that day" — or does that duplicate the no-flights state?

## 6. Help still needed

- **`policy:last` and `dispatch:last`** from the live KV (or a week of `GET /api/dispatch`).
  That single reading settles `q1`: whether the Cron Trigger has ever actually recovered the
  board, and whether `GH_DISPATCH_TOKEN` is set at all.
- **Per-route `history` counts**, to compare against `HISTORY_CAP = 4000` before the survival
  backtest is worth writing.
- **`durationMinutes()` on an unparseable string** — `null` or `0` — because the canary's
  threshold depends on which.
- **The 412 px screenshot** with stale + watch-failing both active, if you can produce one.
- **Any measurement of Cloudflare's cron drift** on a free account. The packet can only say
  "not measured"; a 30-day figure would replace the guess.

## 7. Sending the next one back

The block format worked; two mechanical things to keep it ingestible:

- **Field names need `###`.** Your paste used bare `ID`/`KIND` lines, which the parser does not
  recognise as fields — it had to be normalised before filing. `inbox/TEMPLATE.md` has the exact
  shape.
- **Nothing outside the blocks.** `inbox/` is a public repository, so the quoted email (and any
  address in it) was left out of the filed copy.

Everything else — one idea per block, stable ids, `UNKNOWNS` filled in — was right, and the
`ASKS` fields are what made this round answerable.
