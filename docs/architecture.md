# Architecture

A deep dive to accompany `REVIEW-PACKET.md` §3. Read this when the question is *why is it
shaped like this*, not *what does it do*.

## The single forcing constraint

Frontier's fare endpoint is behind DataDome, which **fingerprints the client, not the
session**. Measured 2026-11-03:

| Client | Result |
|---|---|
| Node `fetch`, no cookie | `302` → `/Flight/Redirect`, 20,379 B challenge, no data |
| Node + valid 31-pair cookie incl. `datadome` | still `302` — blocked |
| Node + that cookie + full Chrome header profile | still `302` — blocked |
| Real **headless** Chromium, logged out | `200`, ~1.09 MB, full GoWild pricing |

Therefore:

- A Cloudflare Worker **cannot** be the collector, and no header or cookie fixes it.
- A browser **can**, and does not need a login.
- The only free compute that runs a headless browser on a schedule is CI.
- **Collection and serving are necessarily two machines.** That is not a design preference;
  it is the shape the measurement forces.

Everything else in this document follows from the consequences of that split: two machines
need a transport, a credential split, a schedule that survives being throttled, and a data
contract they both agree on.

## The two halves

```
GitHub Actions (public repo → unmetered runners)
  sweep.yml      cron */15  +  recovery entry 5,20,35,50
                 └─ npm run lint  (BEFORE Chromium install — a broken collector
                    must never spend a request)
                 └─ npm ci --ignore-scripts; install Chromium
                 └─ node collector/collect.mjs
                       ├─ warm up on booking.flyfrontier.com/    (critical, see below)
                       ├─ N routes × M dates, sequential, 2–5 s jitter
                       ├─ parse → merge with the previous snapshot
                       └─ POST /api/ingest  (write token)   OR   state.json on disk

Cloudflare Worker (free tier)
  fetch()    /s/<TOKEN>  /rdu  /api/board  /api/ingest  /api/push/*  /api/dispatch
  scheduled() the stale-board gate → GitHub workflow_dispatch
             └─ KV: state:rdu · w:rdu:<DEST> · o:rdu · subs
```

**The Worker never touches Frontier.** No scraper, no cookie, no browser. Every response is a
KV read plus string rendering. That is why serving is fast, free and trivially debuggable —
and why a Worker is viable here at all.

**The collector never reads the board** except in `tools/recovery-gate.mjs`, which reads the
board's own `ageMinutes` to decide whether to sweep at all. One direction, one exception.

## Why the warm-up URL matters

Warming up on `https://booking.flyfrontier.com/` (the root) returns the full payload.

Warming up on `/Flight/Select` lands on `/Flight/Redirect`, and **every subsequent request
then bounces to `www`**, which has no such path and answers **404 in 1,728 bytes**. That 404
looks exactly like a bot block, and it was misread as one for an entire sweep. This is the
single most expensive undocumented fact in the project.

## The budget, and the honest cadence

GitHub's `*/15` cron does not deliver every 15 minutes on a free runner. Measured 2026-11-04:
**24 runs in 24 h, median gap 60 min, range 42–81.**

So the code does not pretend. It rotates:

| Mechanism | Implementation | Effect |
|---|---|---|
| Route shard | `routeShard` / `shardRoutes` in `src/routes.js` | 7 of 14 routes per tick |
| Tick-driven rotation | `nextShard`, persisted as `state.lastShard` | alternates on **tick count**, never clock parity (a 15-min grid repeats clock parity in 4 slots) |
| Request budget | `SWEEP_MAX_REQUESTS` = 14 (rdu) | requests, not routes: budget ÷ dates routes per date, from a clock-driven offset so a shard tail is not starved |
| Departure-aware window | `departuresFinished` | after today's last departure, spend the slot on day-after-tomorrow |
| Carry | `mergeSweeps` | an unasked route keeps its rows and its original `fetchedAt` |
| Abort | `refusalEndsSweep` | two refusals in a row abort the sweep; a safety net, not a licence to ask for more |
| Recovery | `tools/recovery-gate.mjs` | the second cron sweeps **only** when the board is ≥40 min old |
| Lead probe | `leadProbeDue` / `leadProbePlan` | ~1 tick in 7 buys 2 routes × 7 dates instead of 7 × 2 |

### Why the lead probe exists

The two-date window **censored** every release observation at 48 h. Lead time — "how far ahead
does this flight release its GoWild seats" — cannot be learned from a window that never opens
wider, however long you collect. The weekly probe widens the window at the cost of depth, and
writes only `firstSeen`, `fares`, `leadProbe`, `leadProbeCursor` — never `sweeps`, `lastShard`
or `lastError` — so the board is left exactly as it was and no alert fires for dates the page
does not list.

## The scheduling ceiling — the one thing this design cannot fix

A second cron entry is a second `schedule` event **in the same congested queue**, and the gate
runs *inside* a run. If GitHub drops the event, no run exists, so no gate can fire.

Measured 2026-11-11: recovery entries at 16:35, 16:50 and 17:05 UTC produced **no run record
at all**, while all three boards sat 6–9 hours stale.

The only real fix is a **different queue**:

```
Cloudflare Cron Trigger (*/15)
   └─ reads its own board age
        ├─ age < 40 min      → do nothing
        └─ age ≥ 40 min      → cooldown 10 min, then POST
                               GitHub /dispatches  (Actions: write PAT)
```

`workflow_dispatch` is a separate queue and starts in seconds. Properties that matter:

- **Unset secret is a supported state.** The receiver logs why it did nothing; the sweep keeps
  running on GitHub's own schedule.
- **A rejected dispatch does not burn the cooldown**, so the next tick retries.
- **The token never appears in a result** (asserted by `test/dispatch.mjs`).
- `GET /api/dispatch` (Bearer, or the deprecated `?token=`) runs the same gate by hand and
  reports what it decided and why.
- `/api/ingest?dryRun=1` proves the write credential in one request, so a run can never spend
  28 fare requests to discover it cannot write.

Residual weakness, stated honestly: this puts an `Actions: write` token in a second place, and
it is a workaround for a free-tier scheduler. It is the least elegant part of the system.

## Request lifecycle, end to end

1. `sweep.yml` fires; `npm run lint` runs **before** Chromium install (a `no-undef` defect
   must cost zero Frontier requests).
2. `collector/collect.mjs` loads an optional cookie, **logging only the pair count**. `0 pairs`
   is a supported mode and is what every scheduled run has used.
3. Chromium warms up on the booking root.
4. For each route in the shard, for each date in the window: navigate, wait, capture the
   payload. Sequential, 2–5 s randomised. **No retries** — a retry is a second request.
5. `collector/parse.mjs` normalises: filter `goWildFare > 0` (kills the `-1` sentinel), parse
   `duration`, normalise `"3 Seats Left!"` to a seat count that keeps `0`, flag `+1` arrivals.
6. `classifyFailure(sweeps)` decides whether anything parsed. `null` ⇒ write; otherwise keep
   the previous snapshot and set `lastError`.
7. `mergeSweeps` carries unasked routes with their real `fetchedAt`.
8. POST to `/api/ingest` with the **write** token.
9. The Worker reads the previous snapshot (the baseline for every watch), writes the new one,
   **then** evaluates watches via `ctx.waitUntil` — after the write, never before, because a
   notification provider having a bad day must not be able to cost the snapshot it reports on.
10. Watch events are enqueued into the outbox; `sweepOutbox` delivers with backoff.

## Where the seams are

| Seam | Why it is a seam, and what holds it together |
|---|---|
| CI ↔ Worker | Two credentials (read/write), two failure domains, one JSON contract. `?dryRun=1` exists to prove the seam without spending a sweep. |
| Worker ↔ KV | Last-write-wins on one document. Watches live in their own keys so a watch write cannot damage the board. |
| Worker ↔ push service | `201` means *accepted*, not *shown*. Chrome drops undecryptable payloads silently. Held together by the suite decrypting what the Worker encrypts. |
| Worker ↔ GitHub | The dispatch gate. Deliberately a no-op without its secret. |
| Web board ↔ Android app | The app currently has **no network permission**; it reads a bundled fixture and says `SAMPLE`. The intended seam is `GET /api/board`. |

## Deliberate refusals

Recorded because each one will otherwise be proposed again:

- **No headless-browser-as-a-service.** Every option is paid or rate-limited; the constraint is
  $0.
- **No scraping from the Worker via a proxy or a rendering API.** Same reason, plus it hides
  the fingerprinting problem rather than solving it.
- **No parallel route fetches.** Politeness is non-negotiable and the burst has a measured
  refusal zone.
- **No retries.** A retry is a second request against a host that just declined.
- **No third-party push topic.** An `ntfy` topic existed and was retired: the point of doing
  VAPID by hand is that the installed PWA is the only notifier, so there is no second app to
  trust and one log that matches the notification stream.
