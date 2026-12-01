# PLAN-WEEK — a seven-day window, an observation log, and projected slots

Written 2026-11-13. This is the plan for the week-projection brief. It is **not**
`PLAN.md`: that file was demoted to history by T7 on 2026-11-11 and must stay a
record, not a to-do list. Step 1 of the brief asked for the arithmetic, the schema,
the scoring formula and the rollback rule *before* code, and this file is that
answer.

**Nothing below is built yet.** Steps 2–7 are gated on this file being agreed.

---

## Part 0 — the review: what already exists

The brief reads as if a seven-day projection is greenfield. It is not. Four pieces
of the target already exist, and two of them are load-bearing enough that building
the brief literally would duplicate them.

| Already in the repo | Where | What it gives the projection |
|---|---|---|
| **Slot-level schedule ledger** — per route, per weekday, per departure clock: `n`, `dates[]`, `lastSeen`, `confidence` (`single` <2, `repeated` 2–5, `established` ≥6) | `src/ledger.mjs`, live in `/api/board.ledger` (12 routes, 14-day window; ATL alone: 60 observations) | The slot skeleton, its sample count, and an existing honesty ladder. Live proof: `{"dep":"16:48","weekday":"Sunday","n":1,"confidence":"single"}` |
| **Long-horizon probe, 7 dates, weekly** — 2 routes × 7 dates spent *inside* the existing budget (`LEAD_PROBE_MAX_DATES = 7`, `LEAD_PROBE_GAP_MS = 6.5d`), writing only `firstSeen`, `fares`, `leadProbe`, `leadProbeCursor` | `src/routes.js`, `collector/collect.mjs` | Days 3–7 have been sampled once a week since 2026-11-12, at zero added cost. This is the only existing evidence about days 3–7 |
| **Release-timing model with censoring** — `medianHour`, `medianLead`, sightings already on sale excluded as "our own sweep clock" | `src/timing.mjs` (`MIN_SAMPLES = 10`) | Lead-time machinery the brief asks for, with a censoring distinction already argued in the file |
| **The 3-hour fare ceiling** — rows older than 180 min are withheld, not shown | `src/board.js` `MAX_ROW_AGE_MIN = 180` | Exactly the "observation older than 180 minutes is a memory" rule the brief asks for |
| **Blackout calendar + the price tell** — `BLACKOUT_DATES`, `$317.96` observed on 2026-11-24 vs `$15.41` normally | `src/routes.js`, `src/board.js:212` | The hard gate the brief asks for |

### Six things to change in the brief before building it

**1. The budget arithmetic contradicts the budget ceiling.** The brief says "added
load must not exceed 30 requests per hour" and "compute the real number from 14
routes × 6 dates". `14 × 6 = 84` in a single pass. An 84-request burst is three
times the largest burst ever measured clean, and a refusal aborts a sweep. The
number cannot be 84 per run. See Part 1.

**2. "Days 2 through 6" and "6 dates" are not the same window.** Days 1–2 are Tier A
(today, tomorrow), so the projected band is days **3–7 = 5 dates**. The brief's
`×6` double-counts tomorrow. 14 × 5 = 70, not 84.

**3. Tier B and the weekly lead probe overlap, and must not both answer the same
question.** The probe's job is *release* evidence (when a seat appears, how far
ahead). Tier B's job is *existence* evidence (what departs). If Tier B rows are
allowed into `firstSeen`, `timing` or `frequency`, then every route gets five extra
"no GoWild" sightings per slot per pass — because `-1` on days 3–7 is *normal*, not
a refusal — and the timing model will report that GoWild "opens" a week out at the
rate Frontier's not-yet-released window happens to look. **Tier B writes schedule
existence only. It never writes `firstSeen`, `timing`, `frequency` or `schedule`
verdicts.** This is the single most important invariant in the whole brief and it is
currently only implied.

**4. A per-observation log of 30 days does not fit one KV value.** Arithmetic in
Part 3. It needs a week-sharded key, and the shard is a schema decision, not an
implementation detail.

**5. The pairs view needs a reverse lane that does not exist.** A round trip is
RDU→X on day *i* and X→RDU on day *j*. Every request this project has ever made is
`o1=RDU`. Without `o1=<dest>&d1=RDU`, a "pair" can only be two same-direction trips,
which is not a round trip and would be dishonest to label as one. COLLECTION.md
Block N3 priced this at **+2 requests/tick, ATL only**. Either pay it or label the
view "two trips, not a return". **This is a decision for the orchestrator, not for
me** — see Q1.

**6. A fourth sample floor would arrive silently.** The repo already has three:
`timing` needs 10, `pricing` needs 3, `ledger` calls 6 `established`. The brief adds
5. Four floors with no stated relationship is how a reader concludes one number is a
bug. Part 4 keeps 5 and says why it differs from 10.

---

## Part 1 — the budget arithmetic (this is the number the brief asked for)

### What a request buys

One request is one `GET /Flight/InternalSelect?o1=RDU&d1=<dest>&dd1=<date>` — a
single (route, date) pair. There is no multi-date request; `SWEEP_DAYS` is a loop.

### Tier A today, measured

```
14 routes × 2 dates            = 28 requests per tick
live /api/board: requests 28, routes 14, ok 28, refused 0, shard 0
```

### Tier B grid, days 3–7

```
14 routes × 5 dates            = 70 requests for one complete pass
(brief's "×6" would be        = 84 — rejected, see Part 0.2)
```

### Why 70 cannot be one burst

The only burst sizes this project has measured clean are 14 and 28 (28/28 answered
on 2026-11-03 and again on 2026-11-12). The refusals on 2026-11-02 followed a day of
heavy probing, not a single large burst — so the safe statement is "28 is proven, 84
is untested and 12× the smallest proven failure". A refusal aborts the sweep by
design, so an 84-burst that trips at request 40 loses the remaining 44 and, worse,
spends an hour of Frontier goodwill to learn nothing.

### The ceiling, solved honestly

The brief's ceiling is **30 requests per hour of added load**. Tier A's 28 already
occupies that hour when both land together, so the binding constraint is the
*combined* burst, not Tier B alone:

| Option | Per run | Runs/day | Full refresh | Peak hour (A+B) | Verdict |
|---|---|---|---|---|---|
| 84 in one run | 84 | 8 | 3 h | 112 | **rejected** — untested burst, 3.7× proven |
| 28 × 3 runs | 28 | 8 | 9 h | 56 | 2× proven burst, 56/h unmeasured |
| **14 × 5 runs** | **14** | **8** | **15 h** | **42** | **chosen** — each burst ≤ the proven 28; added load 14/h |
| 7 × 10 runs | 7 | 8 | ~1.7 days | 35 | too slow to be a schedule |

**Chosen: 14 requests per Tier B run, one run every 3 hours, rotating.**

```
14 requests/run × 8 runs/day   = 112 requests/day
average added load             = 4.7 requests/hour
peak hour (Tier A + Tier B)    = 42, of which 14 is the addition
full pass over days 3–7        = 70/14 = 5 runs = 15 hours
```

15 hours to refresh a schedule that changes on the order of weeks is not a defect;
it is the price of politeness. The page states the age per date, so the number is
never implied to be fresher than it is.

**Rotation, not truncation.** Each run takes the 14 (route, date) pairs with the
oldest `lastSeen` for that date. That satisfies "drop Tier B dates oldest-first"
without ever starving a date: a dropped pair is simply the *first* pair the next run
picks up.

### Isolation from Tier A

- Tier B is its **own** schedule entry and its own dispatch. It never runs inside a
  Tier A run, because that would make one Chromium session spend 42 requests.
- Both sit in the **same** GitHub Actions concurrency group (`gowild-sweep`), which
  is the existing "exactly one process touches Frontier" guarantee. If a Tier A
  sweep holds the group, Tier B waits or exits; it never overlaps.
- Tier B checks Tier A's freshness first: if `ageMinutes < 40`, Tier A is healthy and
  nothing about Tier B may delay it — Tier B proceeds only after Tier A's write.
- A Tier B failure is **never** allowed to touch `state`, `updatedAt`, `lastSweep`,
  `aborted` or `lastError`. Its only writes are its own log key and its own
  `tierb:*` bookkeeping.

---

## Part 2 — the log schema

Separate from the `state` snapshot. Append-only. Never overwrites a historical row.

### One row per (route, departure date, departure clock) per observation

```jsonc
{
  "r":  "ATL",              // route (IATA, RDU origin)
  "d":  "2026-11-18",       // departure date, America/New_York civil date
  "t":  "16:48",            // departure clock, ET, HH:MM
  "o":  1794613865859,      // observed at (ms epoch, this sweep)
  "gw": 25.21,              // all-in when GoWild present, else null
  "std": 89.00,             // standard fare when returned, else null
  "seats": "3 Seats Left!", // the string Frontier returned, or null
  "k":  "B",                // tier: "A" (today/tomorrow) or "B" (days 3-7)
  "c":  0                   // 1 when the row was carried, 0 when freshly fetched
}
```

Keys are short because this is the one store that grows with time: 110 bytes per row
compact versus ~210 verbose. `t` is the slot identity; `gw` being `null` is a real
observation ("this departure existed and had no GoWild"), not a missing sample —
that distinction is the whole point of the log.

### Storage layout, and why

```
obs:<week>          e.g. obs:2026-W46, one key per ISO week of OBSERVATION time
obs:index           { weeks: [ ... ], rows: n, bytes: n, prunedAt }
```

Row volume, from the chosen budget:

```
14 route-dates per run × ~8 departures   = ~112 rows per run
× 8 runs/day                             = ~896 rows/day
× 30 days                                = ~26,880 rows
× 110 B                                  = ~3.0 MB total
per weekly key (÷5 weeks)                = ~700 KB, rewritten ~8×/day
```

One key for 30 days would be ~3 MB rewritten on every run — inside KV's 25 MB value
limit but the wrong shape: every append rewrites everything, and one corrupt write
loses a month. Weekly shards cap a loss at a week and keep the write at ~700 KB.
A single key is also what the KV 25 MB ceiling would eventually hit if Tier B is
ever widened to more routes.

**Retention:** on every write, drop rows whose `o` is older than 30 days, then drop
empty week keys. This is the "pruned on write" rule. A week key is deleted only when
it is empty *and* its newest observation is older than the TTL, so a quiet week
cannot delete a key another run is appending to.

**Never gated by the digest.** The snapshot is digest-gated; the log is not. Two
identical sweeps must produce two rows, because "still there, still no GoWild" is
the observation that makes `pExists` honest.

### What the log must never contain

No payload, no token, no cookie, no URL, no subscriber id. It is a fare-and-schedule
fact about a flight, not a copy of the request.

---

## Part 3 — the projection

Per (route, departure clock) slot. **From the log only.** No score comes from the
snapshot, because the snapshot is digest-gated and forgets.

### Inputs, and their honest denominators

```
obs      = rows for this (route, t) inside 30 days, with k ∈ {A,B}
dates    = distinct departure dates among them
opens    = rows where gw !== null
exists   = rows where the departure was present at all (all rows are, by definition)
pOpen    = opens / obs                  (null when obs = 0)
pExists  = dates_evaluated / dates_possible
leadH    = median( (departure - firstGoWildSighting) / 1h )   over dates that opened
price    = median( gw )                 over opens
wd       = count by weekday of departure date
ageMin   = now - max(o)                 the newest observation of this slot
```

`pExists` needs one more word. `dates_possible` is the number of distinct dates for
which Tier B (or A) could have observed this route at all — a date the collector
never asked about is not evidence of absence, and counting it would punish a route
for our own budget. The denominator is the count of dates on which at least one row
for this (route, date) exists in the log, at any clock. Below 1, `pExists` is null.

### The score

```
S = 100 × ( 0.60 · pOpen  +  0.25 · pExists  +  0.15 · leadFit )
```

- `leadFit = clamp(medianLeadHours / 48, 0, 1)` — a slot that historically opened
  two days out is plannable; one that opens four hours out is not, however often it
  opens. 48 h is the brief's own planning horizon.
- Rounded to an integer, clamped to 0–100.
- Weights are stated here, not buried: open rate dominates because it is the
  question ("will it open?"), existence is second because a slot that only exists
  one day in three is not a plan, lead fit is a tie-breaker.

### Bands

| Score | Label |
|---|---|
| 70–100 | likely |
| 45–69 | possible |
| 20–44 | unlikely |
| 0–19 | rare |

### Gates — each one forces 0, with a stated reason, never a blank

| Gate | Rule | Reason string |
|---|---|---|
| Cold start | `obs < 5` | `insufficient history` | — and **no number is printed**, per the brief |
| Blackout | date ∈ `BLACKOUT_DATES` | `peak day — not bookable with the pass` |
| Price tell | `std ≥ 200` or `gw ≥ 200` on a skeleton row | `fare looks like a peak-day charge` |
| Stale | `ageMin > 180` (reuses `MAX_ROW_AGE_MIN`) | `observation too old` |

The gates are checked **before** the score is computed, and the row renders as a
schedule row with a dash. A stale slot is not scored 0 — 0 is a claim ("rare"), and
a stale slot has no claim. That distinction is the same one `board.js` already makes
between *withheld* and *no flights*.

### Why the cold-start floor is 5 while `timing` needs 10

`timing` prints a **median hour** — a claim that a specific clock time is where
seats appear. That needs 10. The projection prints a **band for a slot that already
has a clock** and whose existence is directly observed; 5 sightings is enough to say
"opened on 3 of 5 dates", which is the coarsest useful claim. This is written down
because a fourth unexplained floor would read as a bug.

---

## Part 4 — the pairs view

```
pair = { out: slot(route, date_i), ret: slot(route, date_j), j > i }
score = min(out.S, ret.S)          // the trip fails at its weaker leg
sort  = score desc, then (out.price + ret.price) asc
```

Both legs are projected, never priced as a trip: no itinerary is being sold to
anyone, and the total is labelled **projected** with both sample sizes inline.

**The honest caveat, stated per row:** without a reverse lane both legs leave RDU.
The view is therefore labelled **"two trips, not a return"** unless Q1 authorises the
reverse sweep. It is a schedule-planning aid, not a round-trip fare.

---

## Part 5 — failure states (existing table style)

| State | What the reader sees | What must NOT happen |
|---|---|---|
| Tier B blocked, Tier A fine | `projection stale, live fares unaffected` + last good projection with its age | the red bot-protection banner must not appear |
| No history at all | `no pattern data yet — projecting schedule only` + the schedule rows | an empty projected day |
| Budget short | `projection paused, request budget` + the dates dropped, oldest-first | silently showing fewer dates |
| Blackout date in window | existing peak-day treatment, extended to projected rows | a projected row priced as bookable |
| Tier B disabled (rollback) | `projection paused by rollback` + the reason and the date | a projection that looks live |
| Empty projected day | schedule skeleton with dashes, or the date's own reason | an empty grid (invariant 1) |

---

## Part 6 — the rollback rule

Three triggers, all mechanical, all leaving Tier A untouched:

1. **One refusal** in a Tier B run → skip the next Tier B run (one-skip, mirroring the
   existing refusal cool-down). Two refusals in any three runs → `TIER_B=0`.
2. **A log write fails** → Tier B stops immediately. The log is the product; a run
   that cannot append is spending requests to lose data.
3. **A weekly log key exceeds 5 MB** → stop appending, report the key and its row
   count. That is the signal that the row shape or the retention is wrong, and it
   must be a loud stop rather than a silent truncation.

Rollback is `TIER_B=0` — a flag, not a revert. The snapshot, the log, the last good
projection and every live fare stay exactly where they are; the page says
`projection paused by rollback` with the trigger and the date.

Rolling forward again requires a human: no automatic re-enable, because the trigger
is evidence that our politeness budget assumption was wrong.

---

## Part 7 — order of work, and what each step's test must prove

| Step | File(s) | Test that must fail before it passes |
|---|---|---|
| 2. Schema + writer | `src/obslog.mjs` | a second identical sweep appends a second row (proves the digest does not gate it); a row 31 days old is pruned on write; a week key is deleted only when empty and expired |
| 3. Tier B collector, `TIER_B=0` default, dry-run only | `collector/collect.mjs`, `src/routes.js` | the plan takes the 14 oldest (route,date) pairs; a 70-request grid never becomes one burst; a Tier B run writes no `state`, `firstSeen`, `timing` or `frequency` key |
| 4. Scoring | `src/projection.mjs` | cold start at `obs = 4` prints no number; `obs = 5` prints a band; a blackout date scores 0 with its reason; an observation 181 min old has no score at all; the four gates each trip independently |
| 5. UI, live + projected bands | `src/render.js` — **owned by another agent right now** (see the dirty tree) | days 1–2 byte-identical to today's render; a projected day with no history renders dashes, not zeros; no empty grid |
| 6. Pairs | `src/projection.mjs`, `render.js` | pair score = min of legs; sort order; the "two trips, not a return" label when no reverse lane exists |
| 7. Scheduler + docs | `tools/tierb.ps1`, README, AGENTS, MONITOR, FAILURES | the guard exits 1 when a run is already live; the 40-min age gate is reused, not re-invented; `TIER_B=0` leaves every Tier A behaviour identical |

Steps 2–4 are safe to build now. **Step 5 is blocked on file ownership**: `src/render.js`
and `test/updates.mjs` are modified in the working tree by another agent and must not
be edited until that work lands.

---

## Open questions — these need the orchestrator, and I am not guessing them

**Q1. The reverse lane.** A pairs view without `o1=<dest>&d1=RDU` shows two outbound
trips. Pay +2 requests/tick for ATL only (COLLECTION.md Block N3), or ship the view
labelled "two trips, not a return"?

**Q2. The 30-requests-per-hour ceiling is about added load, but Frontier sees the
total.** Tier A 28 + Tier B 14 = 42 in the worst hour. Is 42 acceptable, or does the
ceiling mean the *sum* must stay ≤ 30 — in which case Tier B can only run in hours
Tier A did not, and its real cadence is ~every 2 hours at 14 requests?

**Q3. Tier B's `state` footprint.** I have it writing only its own log and
`tierb:*` keys. That means `/api/board` cannot say how fresh the projection is without
reading the log. Is one extra tiny key (`tierb:status`, ~200 B) acceptable, or should
the projection's age be derived from the log's newest row?

**Q4. Retention vs the existing 21-day prune.** `src/pricing.mjs` prunes at 21 days.
The log keeps 30. That is deliberate (the log is the projection's only source and 30
days spans four full weeks of weekday coverage), but it means two retention policies
coexist. Confirm that is intended rather than an oversight to unify.

---

## What this plan changes about the brief, in one list

1. Tier B is **14 requests per run every 3 h**, not 70 or 84 per run — the ceiling
   is satisfied only at 14.
2. The window is **days 3–7, five dates**, not six.
3. Tier B writes **existence only** — never `firstSeen`, `timing`, `frequency`.
4. The log is **week-sharded**, ~700 KB per key, 30 days, pruned on write.
5. Cold start is **5 observations**, stated against `timing`'s 10 and `ledger`'s 6.
6. A stale observation has **no score**, which is not the same as a score of 0.
7. Pairs need either a reverse lane or an honest label — **Q1**.
