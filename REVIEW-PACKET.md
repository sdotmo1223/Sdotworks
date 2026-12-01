# REVIEW PACKET — GoWild RDU Board

**You are reading this because you cannot open the repository.** That is fine. This single
document is written to be understood on its own. It carries the intent, the constraints, the
architecture, the data contracts, the design language, the failure model, the known
weaknesses, and the exact questions the owner wants a second opinion on.

Nothing here is simplified for presentation. Where something is a hack, it says so.

---

## 0. How to read this, and what to do with it

| If you have | Read |
|---|---|
| Only this file | Sections 1–12 give you the whole system. Section 13 lists what is wanted back. Section 14 is the format to send it back in. |
| This file + `project/AGENTS.md` | You now have the invariants and the file-by-file map. That is the working set. |
| This file + `project/README.md` | You now also have deploy mechanics and the full failure-state table. |
| This file + the source | `docs/architecture.md` and `docs/data-and-contracts.md` will save you an hour of reading before the code. |

**The ask is not "find bugs".** The code is tested to a degree that is unusual for a personal
tool (27 suites, ~1,000 assertions, plus adversarial fuzzing). The ask is:

1. **Is the architecture right** for the constraint it was built under, or is there a shape
   that gets the same result with fewer moving parts?
2. **Is anything promised that cannot be delivered** — a claim in the UI that the data
   cannot support?
3. **What is the next 10× idea**, given that the whole thing must stay at $0?

Corrections are wanted and expected. `docs/returning-corrections.md` says how to send one
back so it can be applied without breaking section 7.

**Your reply goes into the repository, not only into the chat.** §14 is the format: one
machine-readable block per idea. The owner files it with a single command, it keeps a stable
id, and it is still readable in a later session with a different model — in your words, not a
summary of them. A correction sent as prose is read once and dies with this window.

---

## 1. What it is

A web page that answers one question, quickly, on a phone:

> *Can I fly somewhere from Raleigh–Durham today or tomorrow, on a Frontier GoWild pass, for
> $50 or less all-in — and which is the best one?*

Frontier's **GoWild** pass is a real fare class: **$0.01 airfare per segment, plus taxes and
fees** (domestic taxes are roughly $15.40). Seats are *capacity controlled per flight*,
*first-come first-served*, and released close to departure. There is no published seat count
and no published release schedule. So the only way to know what is available now is to look,
repeatedly, and remember what you saw.

That produces a second, quieter purpose the project grew into: **it is an observation system
first and a fare board second.** Every sweep records what was available and when it appeared,
which is the only way to learn things Frontier does not document — when seats release, on
which weekdays a route opens, how long a fare survives, and whether a blackout is a blackout.

### Who it is for

**One person.** It is not a product, has no users, no sign-up, and no multi-tenancy. Every
design decision below is cheaper and blunter than it would be for a product, deliberately.

### The three things it is graded on

1. **It works** — the board is correct, and it is never confidently wrong.
2. **It costs $0** — no card, no paid tier, no trial that expires.
3. **Silent failure is impossible** — every degraded state has a visible, specific,
   human-actionable rendering. An empty grid is a *forbidden* state, not a neutral one.

That third one is the spine of the whole design. A board that silently shows nothing looks
exactly like a board that says "no flights today" — and a traveller who trusts it misses a
flight, or worse, stays home.

---

## 2. The measurement that dictates the architecture

This was not assumed. It was measured on 2026-11-03, and it invalidated the project's
original plan (a Worker with a `scheduled()` handler fetching Frontier directly).

| Client | Result |
|---|---|
| `fetch()` from Node, no cookie | `302` → `/Flight/Redirect`, 20,379-byte challenge page, **no data** |
| Node + a **valid** 31-pair session cookie incl. `datadome` | still `302` → `/Flight/Redirect` — **blocked** |
| Node + that cookie + a full Chrome header profile | still `302` → `/Flight/Redirect` — **blocked** |
| Real headless Chromium, **logged out** | `200`, ~1.09 MB, full GoWild pricing |

Conclusion: **the gate is client fingerprinting, not authentication.** DataDome (Frontier's
bot protection) distinguishes a browser from a request library. No header, cookie or proxy
fixes that. And it does not need a login — a browser that warms up on the booking root gets
the full payload anonymously.

Two consequences that define everything downstream:

- **A Cloudflare Worker cannot be the collector.** Workers cannot run a browser, and Workers
  cannot fetch this endpoint. So collection and serving are two different machines.
- **The collector must be a scheduled browser**, i.e. Playwright on a CI runner, because that
  is the only free compute that can run headless Chromium on a cron.

A second correction, made the hard way: the warm-up URL matters. Warming up at
`https://booking.flyfrontier.com/` (the root) returns data. Warming up at `/Flight/Select`
lands on `/Flight/Redirect`, and every subsequent request then bounces to `www`, which has no
such path and answers **404 in 1,728 bytes** — which looks exactly like a block and was
misread as one for a full sweep.

### Why the repository is public

Not for vanity. GitHub Free meters **private** repositories at 2,000 Actions minutes/month.
One sweep is ~2m05s of wall clock, billed as 3 minutes, and the cadence is 15 minutes:
96 runs/day × 3 min ≈ 288 billed minutes/day, which exhausts a private repo's allowance in
about a week — after which Actions stops and **the board dies silently**. Standard runners are
unmetered for public repositories. The project is public so that $0 stays $0.

That was the original justification. It is also why publishing this review copy costs nothing
extra in exposure: the working repository has always been public, and no secret has ever been
committed to it. See `docs/security-and-redaction.md`.

---

## 3. Architecture

```
        GitHub Actions (public repo, free runners)
        cron */15  (+ a recovery entry at 5,20,35,50)
              │
              │  Playwright Chromium, sequential, 2–5 s jitter
              │  warm-up: booking.flyfrontier.com/  → then 7 routes × 2 dates
              ▼
        collector/collect.mjs ──► parse ──► merge with previous snapshot
              │                                    │
              │  POST /api/ingest                  │ no credentials at all?
              │  Authorization: <write token>      └──► state.json on disk
              ▼
        Cloudflare Worker (free tier)
          ├─ POST /api/ingest?profile=rdu   → writes KV key "state:rdu"
          │                                   …then evaluates watches (after the write)
          ├─ GET  /s/<TOKEN>                → the board page (token)
          ├─ GET  /rdu                      → the board page (public, no bell)
          ├─ GET  /api/board                → JSON (token)
          ├─ GET  /api/ingest               → raw snapshot (token)
          ├─ POST /api/push/subscribe|test  → Web Push enrolment + proof
          ├─ GET  /api/dispatch?token=…     → asks GitHub to dispatch the collector
          └─ POST /api/dispatch             → same, for the cron trigger
              │
              ▼
        KV namespace (free tier):  state:rdu · w:rdu:ATL · o:rdu (outbox) · subs
```

Two facts about this shape that matter for a review:

- **The Worker never touches Frontier.** It has no scraper, no cookie, no browser. Every
  request it serves is a KV read plus string rendering. That is why a Worker is viable at all
  and why the serving side can be trivially fast and cheap.
- **The collector is fire-and-forget in one direction only.** It writes a snapshot; it never
  reads the board to decide anything, except through `tools/recovery-gate.mjs`, which reads
  the board's own `ageMinutes` to decide whether to sweep at all.

### The 14-request budget, and why the cadence is a lie

The free CI runner cannot deliver a `*/15` cron. Measured: **24 runs in 24 h, median gap 60
minutes, range 42–81** — GitHub coalesces and drops schedule events under load. So the code
does not pretend to run every 15 minutes; it rotates work so that *every route is still
re-checked inside the freshness ceiling*, at whatever cadence actually arrives.

| Mechanism | What it does |
|---|---|
| **Route shard** | Each tick asks **7 of 14 routes × 2 dates = 14 requests**. Two ticks cover all 14 routes. |
| **Tick-driven rotation** (`nextShard`) | Alternates on *tick count*, not clock parity. Clock parity would repeat under a 15-minute grid; a tick counter cannot. |
| **Departure-aware window** | Once today's last departure has gone, the collector stops asking about today and spends the slot on day-after-tomorrow, so the window stays 48 h ahead at the same 14 requests. |
| **Carry, not blank** | A route not asked about this tick keeps its previous row, stamped with its real fetch time. The page says `7/14 routes re-checked · 7 carried from 22:45 ET`. |
| **Recovery entry** | A second cron (`5,20,35,50`) sweeps **only** if the board is already ≥40 min old. A healthy hour costs one burst, not two. |
| **Weekly lead probe** | ~1 tick in 7 buys **2 routes × 7 dates** instead of 7 routes × 2, because the 2-date window *censored* every lead-time observation at 48 h. Lead time cannot be learned from a window that never opens wider. |

**The hard limit, and the one thing this design cannot fix.** A second cron entry is a second
`schedule` event in the *same congested queue*, and the gate is evaluated *inside a run*. If
GitHub drops the event, no run exists, so no gate can fire. Measured 2026-11-11: three
consecutive recovery slots (16:35, 16:50, 17:05 UTC) produced **no run record at all** while
the boards sat 6–9 hours stale.

The mitigation is an **external** trigger, which is a different queue:

- A Cloudflare Cron Trigger on the Worker every 15 minutes reads its own board age and, when
  stale by >40 min with a 10-minute cooldown, calls GitHub's `workflow_dispatch` with a
  fine-grained PAT (`Actions: write`).
- Without that secret the receiver is a clean no-op that logs why — the sweep keeps running
  on GitHub's own schedule. `GET /api/dispatch?token=…` runs the same gate by hand and
  reports what it decided.

This is the single most fragile part of the system, and section 13 asks about it directly.

---

## 4. The data

### 4.1 What the upstream payload actually gives (and what it does not)

Every one of these was observed, and each one shaped the code:

| Field / behaviour | What it really is |
|---|---|
| `goWildFare` | The **full GoWild price**. There is **no tax or fee field anywhere** in the payload. So the UI labels every price **"estimated all-in"** — it can never present it as a verified total. Observed: **$15.41** nonstop, **$25.21** one-stop. |
| `goWildFareSeatsRemaining` | `null` **or the string** `"3 Seats Left!"` — **never a number**. `0` must survive as "sold out". |
| GoWild disabled | `isGoWildFareEnabled: false` with `goWildFare: -1`. Code filters on `> 0`, so the `-1` sentinel can never surface as `$0.01` or `-$1`. |
| `duration` | Free text, e.g. `"1 day(s) 5 hrs 26 min"`. Needs `durationMinutes()`; next-day arrivals are flagged `+1`. |
| **Blackouts** | **Not announced.** On 2026-11-24 Frontier priced every GoWild seat at **$317.96** with `dateMessage: null`. So blackouts come from a calendar in `src/routes.js`, with an inflated fare as a secondary signal. |
| Non-operating day | `journeys: [ … ]` with `flights: []` — a *successful* empty response, cleanly distinct from a DataDome redirect. This is what makes an honest "no flights on this date" message possible instead of a guess. |

### 4.2 What is stored

One KV key per origin profile (`state:rdu`), a single JSON document. Last-write-wins, which
is the interesting weakness — see §12.

| Field | Purpose | Bound |
|---|---|---|
| `sweeps` | Per-date, per-route rows: departures, fares, seats, `fetchedAt` | current window only |
| `coverage` | Per-route last successful fetch time, so age is per route and not per board | 14 routes |
| `history` | One row per **digest change**: `{ts, date, dest, dep, stops, dur, seats, allin}` | capped, ~last N transitions |
| `firstSeen` | When a (`route`,`date`,`flight`) was first observed — the raw material for lead time | capped at 800 keys |
| `fares` | **Every** itinerary including the pre-flip standard fare, so the GoWild/standard ratio is measurable | bounded |
| `schedule` | Per-date operating matrix (which weekdays a route actually flies) | matrix |
| `lastAttempt` | One record per sweep attempt, so a *dead tick* and the *last good snapshot* are separable | single |
| `lastShard`, `lastError`, `aborted`, `updatedAt` | Rotation state and the honest failure reason | single |

Watches and the outbox live in **separate** keys (`w:<profile>:<DEST>`, `o:<profile>`) so a
watch write can never damage the board.

### 4.3 Why the writes are digest-gated

KV Free is **1,000 writes/day** and **1 write/second/key**. A quiet board therefore costs
**one write per sweep** (96/day), plus one `history` row only when the digest genuinely
changes. Without the digest gate, an unchanged board would burn thousands of writes/day.
This is the entire reason `src/history.js` exists and why `recordObservation()` is
side-effect-free when nothing changed.

---

## 5. Serving: what the page says, and to whom

| Route | Auth | Purpose |
|---|---|---|
| `/s/<TOKEN>` | the board token, in the path | The full board: bells, watch strip, updates log, PWA install. |
| `/rdu` | none | The public read-only board. **No bells** — a notification needs an owner. |
| `/api/board` | token | JSON for the Android app and any scripting. |
| `/api/ingest` | separate **write** token | Snapshot write, plus `?dryRun=1` to prove a credential without spending a sweep. |
| `/api/push/*` | token | Enrolment, a test send, and enrolled-device state. |
| `/api/dispatch` | token | The stale-board gate, run by hand. |

**Two tokens, not one.** The collector holds only the write token; the phone holds only the
read token. A leaked phone URL cannot overwrite the board, and a leaked CI credential cannot
read the watch list. That split was added after the design was already working, and it is one
of the few security decisions that was not retrofitted badly.

**The token is in the path, never a query string.** Query strings land in logs, `Referer`
headers and shell history. An early version used `?token=`; it was replaced.

---

## 6. The notification system (the part with the most novel design)

Each departure row carries a **Watch** button on the token page. Arming one asks two
questions: *which scope* (this date only, or every date until stopped) and *how to be told*.

A watch is a **KV record**, not a browser setting — it survives a closed tab and a new phone.

### 6.1 What fires, and nothing else

| Event | When |
|---|---|
| **opened** | the route had no option under the ceiling and now does |
| **gone** | it had one and now does not — sold out, or repriced above $50 |
| **left** | a watched departure passed its time. Reported as *left*, **never** as *sold out* |
| **cheaper** | the cheapest option dropped by at least a dollar |
| **soon** | a watched departure is inside 3 hours, once per departure |

Three rules carry most of the honesty:

- **Rows older than the 3 h ceiling produce no event at all.** A memory of a seat is not
  evidence that one sold. The board drops rows that have flown, and confusing "the row is
  gone" with "the seat is gone" would page the owner about every flight they watch.
- **The first look after arming only sets a baseline.** No alert fires for the state you
  already knew about when you armed it.
- **The same event on the same departure never repeats inside six hours.**

### 6.2 Delivery is an outbox, not a fire-and-forget POST

This is the design worth reviewing hardest, because it is where most notification systems
quietly lie.

- An event is queued **with its key and its rendered copy**.
- `announced` / `lastEvent` move **only after a 2xx** — so a failed push is retried on later
  sweeps instead of being lost.
- Recoverable failure (5xx, 429, 408, network) backs off **1, 2, 4, then 8 minutes**, five
  attempts total.
- A permanent 4xx kills the entry **immediately** — no point retrying a malformed request.
- A `soon` event is **dropped at its departure** rather than sent late. A notification about a
  plane that has left is not late; it is wrong.
- After the fifth failure the entry is kept as a **DEAD tombstone** (so the same event is
  never re-queued) and the board shows **Watch delivery failing** with the provider's own
  reason. That banner is the only place a silent bell can be noticed.

### 6.3 Three channels, one of which is honestly free

| Channel | Needs | Cost |
|---|---|---|
| **push** | `VAPID_PUBLIC`, `VAPID_PRIVATE`, ≥1 enrolled device | **free** |
| **email** | `RESEND_API_KEY`, `ALERT_EMAIL` (+ optional `ALERT_FROM`) | free tier |
| **text** | `TWILIO_*` ×3, `ALERT_PHONE` | **not free** — off until deliberately added |

A channel whose variables are missing is drawn **off, with the missing variable named**, and a
watch asking for it is saved *with a warning* rather than silently dropped. Nothing is sent
with a secret in a URL, and a provider having a bad day never costs the snapshot.

**Web Push is implemented from scratch, with no dependency:** VAPID ES256 signing (RFC 8292)
and `aes128gcm` payload encryption (RFC 8291) in `src/push.mjs`. It exists because the point
is that *the GoWild app itself is the only app involved* — the installed PWA is the notifier,
there is no third-party topic and no second app to trust. (An earlier version used an `ntfy`
topic; that was retired on 2026-11-13 for exactly this reason.)

The correctness trap worth knowing: **a `201` from the push service means *accepted*, not
*shown*.** Chrome **silently drops a payload it cannot decrypt**, with no message anywhere. So
the test suite *decrypts what the Worker encrypts* rather than trusting the status code.

---

## 7. The nine hard invariants

These are the rules an agent must not break. They exist because each one was broken once and
it cost something real.

1. **An empty grid is a forbidden state.** Every date with no rows renders an explicit reason
   — blocked / error / peak / no-flights / no-GoWild / folded. Always something a human can
   act on.
2. **Never overwrite a good snapshot with a failed sweep.** The board is written only when at
   least one route returns a parseable payload. Otherwise the previous snapshot is kept and
   `lastError` explains why. A sweep where *nothing* parses is a failure, not an empty day.
3. **Never present a price as verified.** It is always **"estimated all-in"**. Never `$0.01`,
   `$NaN`, `$undefined`, or a `-1` sentinel.
4. **Politeness is not negotiable.** Strictly sequential, 2–5 s randomised, exactly one process
   touching Frontier. No parallel route fetches, no retries that multiply requests, no extra
   warm-ups. **14 requests per tick, one origin (RDU).**
5. **Read-only, with a human handoff.** The board never authenticates on the customer's
   behalf, never stores Frontier credentials, and never requests checkout, payment or booking
   endpoints. It may link to Frontier's own search pages.
6. **The session cookie is optional and secret.** Never logged, printed, committed or pasted
   into chat — **only the pair count may be reported**. `0 pairs is a supported mode`, and is
   what every scheduled run has used.
7. **Blackout dates are not announced by Frontier.** They come from the calendar in
   `src/routes.js`, with an inflated fare as a secondary signal. Render
   **`Peak Day Charge $79+`** — never blank, never "no flights".
8. **All date maths is `America/New_York`.** A UTC clock flips the wrong day for four hours
   every night. `easternDate()`, never `new Date().getDate()`.
9. **The phone is driven only through the quiet workspace.** See §10.3 — this one is about a
   human holding the phone, not about code.

---

## 8. Failure states: the table the whole UI is built around

An empty grid is never one of these.

| Condition | What the page shows |
|---|---|
| No snapshot ever written | red **"No data yet — not 'no flights'"** |
| Data > 180 min old (three measured median cron gaps) | amber stale banner + amber timestamp |
| A *fare* older than 180 min | that fare is **withheld**; the date states when it was last checked |
| All routes blocked | red bot-protection banner; previous board preserved |
| Some routes failed | per date: **"`n`/14 routes re-checked · `n` failed"** |
| Half the routes carried (rotation) | **"7/14 routes re-checked · 7 carried from HH:MM ET"** |
| Departures finished for the day | "14 routes carried from 23:30 ET · departures for this date have finished" |
| Blackout date | **`Peak Day Charge $79+`** |
| GoWild exists but all above $50 | **"`n` departures, all above $50.00"** |
| No GoWild seats released | "`n` departures, but no GoWild seats" |
| Route not operating | "No Frontier departures from RDU on this date." |
| Watch delivery failing | banner naming the provider's own status, plus the DEAD entry |
| Two other airports | Not served. `/lga` and `/phl` are switched off until RDU is mastered |

Every row in that table is asserted by a test. `test/shapes.mjs` walks eleven payload shapes
plus a 120-blob fuzz, and requires that each one produces *a status and a visible reason*.

---

## 9. Design and interface

### 9.1 Web board

The web page is a **single server-rendered document** (`src/render.js`, ~2,100 lines) with one
small client script. No framework, no build step, no external request — no fonts, no CDN, no
analytics. It works on a phone with one bar of signal, and it renders before any script runs.

The design language is deliberately **print-sleeve, not dashboard**: matte stock, hard rules,
hairlines, one signal red, monospace for money and times, condensed for cities. **No border
radius, no glow, no frosted glass, no serif.** The generic look it competes with is the
default-component look, so there are no default components.

Principles that survived every review:

- **The best move is above the fold.** One row answers the question; the grid is the evidence.
- **Every row carries its own evidence**: when it was checked, the lowest fare, whether it was
  carried from an earlier fetch, and a *leave by* estimate.
- **Doors are anchors, not tabs.** `Board`, `Log`, `Notes` are anchors — a tab bar over the
  board would put the fare behind a tap and add a second navigation state.
- **`?focus=<event key>` is the arrival path.** A notification opens the exact row and lights
  the log entry that fired it, so the page says *why you are here*.
- It installs as a **PWA**, and the manifest carries **PNG 192 and 512** icons — an SVG-only
  manifest makes Chrome show an install dialog and then mint **nothing**. Measured on the
  phone, 2026-11-12, and why `src/pwa-icons.mjs` exists.

A design review of five external concepts was done (`project/docs/ui-review/BLEND.md`), and
its conclusion is a good capsule of the taste here: *take the interaction, do not take the
code.* The three blended directions it produced — **A · Deck** (segmented control as spine),
**B · Thumb** (bottom dock, first fare at 333 px), **C · Ledger** (hairlines instead of boxes)
— are still unshipped decisions, and section 13 asks about them.

### 9.2 The Android app

A native app for the same board, in **two skins tied to the phone's theme** — dark mode is
**FLAP** (airport split-flap board), light mode is **GRID** (Swiss railway timetable). The
system theme is the only switch; flipping it while the app is open swaps the design live.

**No AndroidX, no AppCompat, no Material, no Compose, no Kotlin, no fonts in the APK.** Every
pixel is drawn with `Canvas` and `Paint` by two classes. That is a statement: the generic look
it competes with *comes from* the default components, so there are none to inherit.

It ships with a **real capture** as its fixture (rebased forward to today/tomorrow, 04:00
clock), every fare and city observed rather than invented, and both skins print `SAMPLE`
where they report freshness — because a bundled snapshot is not a live board. **It has no
network permission yet**, so wiring it to `GET /api/board` is an open item.

### 9.3 The quiet workspace (a design constraint of a different kind)

The owner uses their phone while it is connected. An agent that taps, swipes or launches
competes with them, so `android/agent/` is the only sanctioned way for an agent to drive an
app: `probe` (read-only, always first) → `run --app <pkg>` on a **private overlay display** →
`stop`. **Display 0 belongs to the owner** — never `input`, never `am start` against it. A
refusal (exit 2, "the owner is on a call") is a *correct outcome to report*, not an obstacle
to route around.

Honest note: the virtual tier buys **invisibility, not isolation** — same user, same data.
Only an emulator or work profile isolates, and neither is installed.

---

## 10. How it is verified, and the two bugs that shaped that

`npm test` runs **27 suites** through `test/all.mjs`; `npm run stress` adds **70 adversarial
checks**; `android/agent/test/red.mjs` proves the harness can fail by mutating it ten ways and
requiring each mutation to turn a suite red. Two of the suites are unusual and worth lifting
for any project:

- **`test/doclint.mjs`** fails the gate when `README.md` or `AGENTS.md` names a path or
  workflow that does not exist. Documentation drift becomes a red build instead of a slow rot.
  (It deliberately treats a backticked workflow name as a claim that the file exists — which is
  why two deleted workflows are *not* in backticks in `AGENTS.md`.)
- **`test/shapes.mjs`** walks the payload matrix (clean, blocked, partial, aborted, empty,
  peak, above-ceiling, folded, departed, stale, malformed) and requires a visible reason for
  every one, plus a fuzz that already found a real `500`.

Two failures taught more than any test design:

**A. `node --check` does not resolve identifiers.** On 2026-11-04 a scheduled sweep died with
`boardRows is not defined` *after* spending all 42 Frontier requests and *before* writing the
snapshot. The file parsed; a binding was declared inside `if (!everythingFailed)` and read
outside it. Every gate was green. The fix was a lint rule (`no-undef`, `npm run lint`) placed
**before Chromium install** in the workflow, so a broken collector can never spend a request.

**B. A page can render perfectly and ship JavaScript that does not parse.** In `src/render.js`,
writing `\n` as an escape inside the HTML template literal collapses into a *real newline*,
which breaks the emitted client script while the page still looks perfect — pin, calendar
export and the PWA all die silently. The rule is `String.fromCharCode(13, 10)`, and
`test/stress.mjs` now runs `new Function()` on the emitted script.

The general principle those produced, and the one to hold the code to:
**assert on generated code, not only on markup** — and **side effects must never be able to
cost the snapshot** (the alert block used to run outside any `try`, so one throw in
notification code discarded a paid-for sweep).

---

## 11. Scale, cost and dependencies, stated plainly

| Thing | Reality |
|---|---|
| Language | JavaScript, ESM, no build step, no bundler |
| Runtime | Cloudflare Workers (serving); Node 20 (collecting) |
| Dependencies | `wrangler`, `playwright`, `eslint` — dev only. **Zero runtime dependencies.** |
| Web Push | hand-implemented (no library) |
| Database | one KV document per profile |
| Recurring cost | $0. Workers Free + KV Free + public-repo Actions |
| Requests to Frontier | 14 per tick, sequential, ~2m05s per sweep |
| Routes | RDU **14**; LGA 9 and PHL 22 are defined in code but *unscheduled* |
| Source size | ~12,700 lines across `src/`, `collector/`, `test/`, `tools/`, `android/` |
| Largest single files | `src/render.js` 2,137 · `src/index.js` 1,045 · `collector/collect.mjs` 894 |

The route count is a live example of the project's habit of correcting itself: the widely
repeated *"32 destinations"* figure is an ABC11 article from **2019-05-01**; the verified
count is 14 (FlightConnections 2026-11-02 plus RDU's own nonstop table). BUF is announced but
not operating.

---

## 12. Known weaknesses — the honest list

Read this before proposing anything; several obvious ideas are already rejected here for
reasons.

1. **One KV document, last-write-wins.** The ingest write and a watch write can race. The
   design survives it (watches carry their own last observation, so a missed snapshot does not
   break them) but it is not correct under concurrency, and multi-user anything would need a
   real store. **D1 was not used because it did not exist on the free tier this project
   targeted at design time; that may no longer be true.**
2. **Watches are evaluated only on the ingest path.** If the collector writes straight to KV
   (the legacy `CF_API_TOKEN` path), **no notification ever fires** — that path has no hook.
   It is documented rather than prevented.
3. **The scheduling fix is external.** Section 3. The Worker's cron trigger plus a PAT is a
   workaround for a free-tier scheduler that drops events. It works; it is not elegant, and it
   puts an `Actions: write` token in a second place.
4. **Lead time is censored at 48 h.** The weekly lead probe (2 routes × 7 dates) is a *sample*,
   not coverage. Every release-timing figure on the page is labelled with its denominator for
   this reason, and `src/timing.mjs` refuses to show an hour below `MIN_SAMPLES = 10` — it
   states the count and the shortfall instead.
5. **`src/render.js` is 2,100 lines of template literal.** One document is the right *output*;
   it is not obviously the right *file*. The escape bug in §10 shows the cost of that shape.
6. **The Android app has no network permission.** It renders a bundled snapshot and says
   `SAMPLE`. Wiring it is one permission and one fetch, and it was deliberately not done
   before the web board was solid.
7. **Two origins are half-built.** LGA and PHL profile definitions exist and are tested
   (`test/profiles.mjs`, 9 checks) but are unscheduled, because three airports on one budget
   could not stay inside the freshness ceiling. Re-enabling one is one word in a list — and
   that is a trap: it would halve RDU's effective freshness.
8. **The android-agent harness runs on a real device.** Reads are safe; anything that *acts*
   targets a private overlay display. The isolation claim is honest but limited (same user,
   same data).
9. **The `-1` / `null` / `"3 Seats Left!"` shapes are guesswork hardened by observation.** If
   Frontier changes the payload, the board fails visibly (invariant 2) rather than silently —
   but nothing *detects* a schema change proactively.

---

## 13. What the owner wants back

Ranked by value. Answer any subset; depth beats breadth.

### A. Architecture

1. Is there a **fundamentally different shape** that gets a browser-run collection on a free
   schedule without the cron-drops-events problem? Compare against: external ping service, a
   Worker Cron Trigger calling GitHub, a small always-on box, a browser extension on the
   owner's own phone.
2. Collect-and-serve are split because a Worker cannot run Chromium. **If the collection moved
   to a device the owner already owns**, what breaks and what gets better?
3. `state:rdu` is one last-write-wins document. Is D1 (or anything else that is free) clearly
   better *now*, or is the race genuinely benign at one user?

### B. Honesty of the interface

4. Are there any remaining places where the page **implies knowledge it does not have**? The
   known ones are labelled (*estimated all-in*, carried rows, `MIN_SAMPLES`, `SAMPLE` on the
   phone). Look for the ones that are not.
5. The **`left` vs `sold out`** distinction is the design the owner is most attached to: the
   board drops rows for flights that have flown, and calling that "sold out" would page the
   owner about every flight they watch. Is that distinction carried everywhere it needs to be?

### C. Design

6. **Which blend should ship first** — A · Deck (cheapest real improvement), B · Thumb (333 px
   to the first fare, right ergonomics for the one device it is read on), or C · Ledger (the
   calmest, and the most work)? `project/docs/ui-review/BLEND.md` has the measured comparison.
7. **Coalescing the updates log** is the one proposed change that alters what the page *says*
   rather than how it looks: 64 rows arrive for essentially two routes. The suggested shape is
   one line per `dest+kind+state` with `{dest, kind, n, firstAt, lastAt, state, reasons[]}`.
   Better ideas welcome.
8. The Android app's **theme-is-the-switch** decision (no design switcher at all): brave or
   annoying? It removes a control and a preference store; it also means a light-mode user never
   sees FLAP.

### D. The next 10× idea

9. Given the constraints — **$0, one user, read-only, polite** — what is the highest-leverage
   thing this system could do that it does not? Candidates the owner has considered and not
   built: multi-origin revival; a "can I make it" leave-by estimator using real drive times;
   a shareable read-only board for a friend; fare-survival prediction from the `fares` ledger;
   a route-discovery mode that probes city pairs not currently served.

### E. Corrections

10. Anything in this packet that is **wrong, overstated, or missing**. The owner would rather
    be corrected than agreed with. Format: `docs/returning-corrections.md`.

---

## 14. How your answer gets back into the repository

You cannot open the repository, and the owner cannot reach you outside work hours. So the
answer is not carried *to the owner* — it is carried *through* the owner *into the repository*,
where it is filed, indexed, and still readable months later by a model that has never met you.

Prose does not survive that trip. It gets paraphrased, then lost. **A block does.** Emit one
block per idea, in exactly this shape, with the field names as headings:

```text
=== SDOTWORKS-RESPONSE v1 ===
### ID
recovery-gate-cannot-see-a-missing-run
### KIND
correction
### AREA
collection
### SEVERITY
important
### CONFIDENCE
medium
### INVARIANTS
I5
### CLAIM
The 40-minute recovery gate cannot observe the failure it exists to catch.
### EVIDENCE
The gate is evaluated inside a run. On 2026-11-11 recovery slots at 16:35, 16:50 and 17:05Z
produced no run record at all while all three boards sat 6-9 hours stale.
### CHANGE
Treat the Worker Cron Trigger as the primary trigger in project/PLAN.md and describe the gate
as a second line of defence; the code already does this, the doc does not.
### BREAKS
none — the gate stays, it just stops being described as primary.
### UNKNOWNS
Whether the Cloudflare Cron Trigger is equally subject to coalescing; not measured.
### ASKS
Any evidence from a paid tier, or from a different scheduler, that a 15-minute cron
reliably delivers every tick.
=== END ===
```

Text under a heading runs until the next heading, so wrapped lines and `### sub-headings` inside
a field are safe. Field names are matched case-insensitively.

### The fields

| Field | Required | What it is |
|---|---|---|
| `ID` | yes | A stable, lower-case, hyphenated slug. It becomes the filename and the handle for every later reference to this idea. `recovery-gate-cannot-see-a-missing-run`, not `idea-3`. |
| `KIND` | yes | `correction` (something is wrong), `idea` (something to build), `answer` (a reply to a numbered question in §13), `question` (you need information to continue), `rejected` (a direction you considered and ruled out). **File the rejections too** — they are the only thing that stops a ruled-out idea coming back. |
| `AREA` | yes | `architecture`, `data`, `interface`, `collection`, `design`, `docs`, `operations`. Routes the item to the right reader without re-litigating the whole design. |
| `SEVERITY` | no | `blocking`, `important`, `nice-to-have`, `note`. Defaults to `note`. |
| `CONFIDENCE` | no | `high`, `medium`, `low` — how sure you are that the claim is right, not how sure you are that it matters. |
| `INVARIANTS` | no | `none`, or a list like `I3, I7` from the nine in `project/AGENTS.md`. |
| `CLAIM` | yes | One sentence. If it needs two, it is two blocks. |
| `EVIDENCE` | yes | Why. A measurement, a `file:line` anchor, a counter-example, or a rule of the platform. The project's whole culture is "measured, not assumed"; a change with no evidence gets deferred indefinitely. |
| `CHANGE` | yes | The smallest edit that fixes it — file or doc, and what it becomes. A fenced diff with the path above it is ideal. "This is suboptimal" cannot be applied. |
| `BREAKS` | yes | Which invariant this touches, or `none`. `none` is a fine answer and the one most worth checking twice. |
| `UNKNOWNS` | yes | Where your confidence stopped: what you could not verify from pasted text. **This is the most valuable field in the block** and the one most often skipped. |
| `ASKS` | no | What you need from the owner to go further — a measurement, a log, a screenshot, a decision. |

### What happens to it

1. The owner saves the reply and runs `node tools/ingest-response.mjs <file>`. Validation is
   all-or-nothing: if any block is malformed, nothing is written and every problem is reported
   with a line number.
2. Each block becomes `inbox/<filed-date>-<id>.md` plus a row in `inbox/INDEX.md` with
   `status: open`. It is committed in the reviewer's words.
3. The owner sets the status to `accepted`, `rejected` or `done` and writes the outcome under
   `## Resolution`. The disagreement is kept.
4. A later session starts with `node tools/ingest-response.mjs --list` and reads what is open.
   If a paste ever quotes an id with a resolution attached, treat that item as settled and do
   not reopen it.

### Rules that make the block worth filing

- **One idea per block.** A block that argues three things cannot be accepted or rejected
  cleanly, and its status then means nothing.
- **Follow up by id**, not by re-explaining. `ID: recovery-gate-cannot-see-a-missing-run —
  still true on a paid tier?` is a whole follow-up that costs one line.
- **Never restate this packet.** The file is the record of what is *new*. Restating it makes
  the record unreadable and wastes the context that produced the idea.
- **Never paste a secret, a cookie, a token, a key or the live hostname into a block.**
  `inbox/` is a public repository. The filing tool rejects JWT-shaped and cookie-shaped strings
  and warns on long hex and `*.workers.dev` hostnames, but it cannot catch everything.
- **If the reply is only one line**, send this and nothing else: a single block with `KIND:
  correction`, your `CLAIM`, and the `CHANGE` — the owner would rather have one filed
  correction than five paragraphs that evaporate.

### If you are answering the numbered questions

One block per answer, `KIND: answer`, `ID` like `q4-unlabelled-claims`, and the question number
in the `CLAIM`. That way a follow-up can ask about one answer instead of re-opening all ten.

---

## 15. Glossary

| Term | Meaning |
|---|---|
| **GoWild** | Frontier's discount pass fare class: $0.01/segment + taxes/fees, capacity controlled |
| **all-in / estimated all-in** | Fare as returned. The payload has **no** tax/fee field, so the total cannot be verified and is always labelled an estimate |
| **sweep** | One collection run: warm up, then N routes × M dates, sequentially |
| **shard** | The half of the route list a tick asks about (7 of 14) |
| **carry / carried row** | A row kept from an earlier fetch, stamped with its real fetch time, never re-dated |
| **ceiling** | The price filter, $50.00 all-in |
| **blackout / peak day** | A date GoWild is not bookable; rendered `Peak Day Charge $79+` |
| **watch / bell** | A KV record of interest in a destination, evaluated on each snapshot |
| **outbox** | The durable delivery queue for alert events; `announced` moves only on 2xx |
| **DEAD** | A permanently failed outbox entry, kept as a tombstone so the event never re-queues |
| **quiet workspace** | The agent-only harness that puts an app on a private overlay display instead of the owner's screen |
| **FLAP / GRID** | The Android app's two skins, selected by the phone's theme |
