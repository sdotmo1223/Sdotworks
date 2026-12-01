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
| This file, after round one | Read §16 before §13: it records which of the first review's findings survived checking against the code, and what changed because of them. §17 is the code appendix — excerpts with their reasoning left in. `docs/round-2-summary.md` is the round-two reply, and `docs/code-map.md` indexes the code itself. |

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
          ├─ POST /api/ingest?profile=rdu   → writes KV key "state" (RDU)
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
        KV namespace (free tier):  state · w:rdu:ATL · out:rdu (outbox) · subs
```

Two facts about this shape that matter for a review:

- **The Worker never touches Frontier.** It has no scraper, no cookie, no browser. Every
  request it serves is a KV read plus string rendering. That is why a Worker is viable at all
  and why the serving side can be trivially fast and cheap.
- **The collector is fire-and-forget in one direction only.** It writes a snapshot; it never
  reads the board to decide anything, except through `tools/recovery-gate.mjs`, which reads
  the board's own `ageMinutes` to decide whether to sweep at all.

### The request budget, and why the cadence is a lie

The free CI runner cannot deliver a `*/15` cron. Measured: **24 runs in 24 h, median gap 60
minutes, range 42–81** — GitHub coalesces and drops schedule events under load. So the code
does not pretend to run every 15 minutes; it rotates work so that *every route is still
re-checked inside the freshness ceiling*, at whatever cadence actually arrives.

| Mechanism | What it does |
|---|---|
| **Request budget** | `SWEEP_MAX_REQUESTS` is **28** for RDU (`project/.github/workflows/sweep.yml`), which is a **full 14 routes × 2 dates = 28 requests** per delivered tick. Measured clean 28/28 on 2026-11-03. |
| **Route shard** | When the budget is below a full sweep, a tick asks **7 of 14 routes × 2 dates = 14 requests**; two ticks cover all 14 routes. This is also the one-number revert path. |
| **Tick-driven rotation** (`nextShard`) | Alternates on *tick count*, not clock parity. Clock parity would repeat under a 15-minute grid; a tick counter cannot. |
| **Departure-aware window** | Once today's last departure has gone, the collector stops asking about today and spends the slot on day-after-tomorrow, so the window stays 48 h ahead at the same 28-request budget. |
| **Carry, not blank** | A route not asked about this tick keeps its previous row, stamped with its real fetch time. The page says `n/14 routes re-checked · n carried from 22:45 ET`; a full tick says 14/14. |
| **Recovery entry** | A second cron (`5,20,35,50`) sweeps **only** if the board is already ≥40 min old. A healthy hour costs one burst, not two. |
| **Weekly lead probe** | ~1 tick in 7 buys **2 routes × 7 dates** instead of the normal 14 routes × 2, because the 2-date window *censored* every lead-time observation at 48 h. Lead time cannot be learned from a window that never opens wider. |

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

One KV key per origin profile — literally `state` for RDU, `state:<profile>` for the others —
holding a single JSON document. Last-write-wins, which is the interesting weakness — see §12.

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

Watches and the outbox live in **separate** keys (`w:<profile>:<DEST>`, `out:<profile>`) so a
watch write can never damage the board. The outbox prefix is `out:`, not `o:` — this packet
said `o:`, which round one correctly called out.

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

**The page token is in the path; the API prefers a header.** Query strings land in logs,
`Referer` headers and shell history. The ingest endpoints accept **only** `Authorization:
Bearer` — a `?token=` there is a `401`. The read routes (`/api/board`, `/api/push/*`,
`/api/dispatch`, `/api/watch`) still *accept* a query token for compatibility, and the Worker
marks every such response `Deprecation: true` plus a `Warning: 299` header, so the header form
is what gets adopted. The packet's earlier claim that `?token=` had been removed everywhere was
wrong; see §16.2.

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
   warm-ups. **A bounded burst, one origin (RDU).** The bound is 28 requests on a normal tick
   (14 routes × 2 dates, measured clean 28/28 on 2026-11-03); `SWEEP_MAX_REQUESTS=14` and the
   7-route shard are the revert path (`project/AGENTS.md` still states the old 14 — see §16.1).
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
  carried from an earlier fetch, and a *leave by* time — departure minus a **fixed 120-minute
  airport buffer**, not live traffic — a label the first review rightly called an
  overstatement (§16.3).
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
| Requests to Frontier | 28 on a normal tick (14 routes × 2 dates; 14 on the weekly probe tick), sequential, ~2–3 min per sweep; the 14-request shard is the revert path |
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

1. **Every KV record is last-write-wins, and the watch record has two writers.** The board
   (`state`) has one writer, so the board itself is safe. But `w:rdu:<DEST>` is written by the
   phone (`POST /api/watch` reads the record and writes it back) and by the ingest path
   (`evaluateWatches` → `saveWatch`, `markDelivered`) — so a channel edit made during a sweep
   can lose the `announced` advance (re-firing an alert), and a delete can be undone by a save
   that listed the record before the delete landed. The outbox (`out:rdu`) is a single array
   with **one** writer path today, so its clobber needs two overlapping ingest requests. Both
   shrink to one key per fact (per-event outbox keys; watch settings separate from watch
   state) or need a store with atomic updates. **D1 was not used because it did not exist on
   the free tier this project targeted at design time; that may no longer be true.**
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

Ranked by value. Answer any subset; depth beats breadth. Round one's answers are in §16 —
do not re-derive them.

### A. Architecture

1. Is there a **fundamentally different shape** that gets a browser-run collection on a free
   schedule without the cron-drops-events problem? Compare against: external ping service, a
   Worker Cron Trigger calling GitHub, a small always-on box, a browser extension on the
   owner's own phone.
2. Collect-and-serve are split because a Worker cannot run Chromium. **If the collection moved
   to a device the owner already owns**, what breaks and what gets better?
3. Every KV record is last-write-wins. The board has one writer; the **watch record** has two
   (the phone's edit and the ingest path's evaluation). Is D1 — free tier, 100k writes/day —
   clearly better *now*, or is splitting the watch record enough at one user? (The packet's
   earlier claim that the board raced a watch write was wrong; §16.3 has the correction.)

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
| **shard** | The half of the route list a tick asks about when the budget is below a full sweep (7 of 14) |
| **carry / carried row** | A row kept from an earlier fetch, stamped with its real fetch time, never re-dated |
| **ceiling** | The price filter, $50.00 all-in |
| **blackout / peak day** | A date GoWild is not bookable; rendered `Peak Day Charge $79+` |
| **watch / bell** | A KV record of interest in a destination, evaluated on each snapshot |
| **outbox** | The durable delivery queue for alert events; `announced` moves only on 2xx |
| **DEAD** | A permanently failed outbox entry, kept as a tombstone so the event never re-queues |
| **quiet workspace** | The agent-only harness that puts an app on a private overlay display instead of the owner's screen |
| **FLAP / GRID** | The Android app's two skins, selected by the phone's theme |

---

## 16. Round one: the review, checked against the code

*Added 2026-12-01. Every claim below was tested against `project/` — the verbatim source — rather
than answered from this packet. The review arrived as prose; its findings are recorded here with
a verdict, so the second round starts from what the code does.*

| # | The review's finding | Verdict | Checked in |
|---|---|---|---|
| 1 | `?token=` still used in live docs, contradicting "never a query string" | **Right, and worse than reported** | `docs/operations.md` steps 1–2 cannot work at all; `handleIngest` in `src/index.js` |
| 2 | The watch/ingest race is misdescribed; the outbox race matters more | **Half right** — the misdescription is real, the ranking is not | `src/outbox.mjs`, `src/watch.mjs`, `scheduled()` in `src/index.js` |
| 3 | "sold out" overstates a closed GoWild bucket | **Right in substance, wrong about a contradiction** | the seat badge in `src/render.js` |
| 4 | "leave by" is shipped but listed as not built | **Right; the buffer is 120 min, not 80** | `src/board.js:29,181`; `src/render.js:544` |
| 5 | `delivered · shown` claims visibility the server lacks | **Right result, wrong mechanism** — the beacon exists; the log entry never carries its ack | service worker in `src/index.js`; `outboxStatus()`; `src/render.js:312–325` |
| 6 | Both schedulers can die with no push | **Wrong** — a stale push exists, but it is pull-triggered only | `maybeStaleAlert()` in `src/index.js` |
| 7 | Partial schema drift blanks seat counts with no error | **Right, and `seats n/a` is the visible tell** | `classifyFailure` in `collector/parse.mjs:113` |
| 8 | Remove GitHub's recovery cron now that the Worker triggers it | **Declined for now** — the trigger is configured; the secret's state is unmeasured | `wrangler.toml:41`; `src/dispatch.mjs` |
| 9 | Ship log coalescing as a data-only change first | **Already shipped** on 2026-11-13 | grouping in `src/render.js` |

### 16.1 The correction the review could not make: the burst is 28, not 14

The packet said 14 requests per tick and 7 of 14 routes. That was true until 2026-11-12. The
workflow now budgets 28 for RDU, and the collector takes the whole list when the budget covers
it:

```yaml
# project/.github/workflows/sweep.yml
rdu) BUDGET=28 ;;
```

```js
// project/collector/collect.mjs
const wholeList = !forced && !probeDue && requestedBudget >= routePool.length * dates.length;
```

So a normal delivered tick asks **all 14 routes × 2 dates = 28 requests** (the weekly probe
tick is 2 routes × 7 dates = 14), and the 7-route shard is
now only the revert path — `SWEEP_MAX_REQUESTS=14`, one number, already written into the
workflow's own rollback comment. `project/AGENTS.md` still states 14, which is a doc bug in the
source copy, not the current behaviour. §3, §7 and §11 of this packet are corrected.

Why it changes the review: anything that leaned on "14 requests" leaned on half the number, and
the cost of the double sweep the review wants removed is 28 requests, not 14.

### 16.2 Finding 1 — the token contradiction, stated precisely

The contradiction is real. The exact shape is:

- `POST /api/ingest` and `GET /api/ingest` **require** `Authorization: Bearer`. A query token
  is ignored and answered `401` — so `docs/operations.md` steps 1 and 2 (`GET
  /api/ingest?token=…`, `POST /api/ingest?token=…&dryRun=1`) fail as written. They predate the
  read/write token split.
- `/api/board`, `/api/push/*`, `/api/dispatch` and `/api/watch` still accept `?token=`. The
  Worker wraps such responses with `Deprecation: true` and a `Warning: 299` header naming the
  header form.
- Pages keep the token in the path (`/s/<TOKEN>`).

`docs/operations.md` and `docs/data-and-contracts.md` now say this. The remaining work item is
removing the compatibility path, which needs a deploy and a phone check before the query form
can be called gone.

### 16.3 Findings 2–5, where the review was right and where it was not

**The race (finding 2).** Right that `state` and a watch write never race — watches are
`w:rdu:<DEST>`. Not right about the rest: the outbox is `out:rdu`, not `o:rdu`, and
`scheduled()` does **not** sweep it. `scheduled()` runs `maybeDispatch` and `runPolicy`, and
`runPolicy` only *reads* `outboxStatus`. The outbox has one writer path (`evaluateWatches` on
ingest, including its `waitUntil`), so a clobber needs two overlapping ingest requests — rare,
because the workflow has a concurrency group and one collector.

The **watch record** is the more exposed one, the opposite of the review's ranking:
`POST /api/watch` reads a record and writes it back (so it can overwrite an `announced` advance
made by `markDelivered`, re-firing an alert), and `evaluateWatches` saves a record it listed
before a delete landed (so a delete can be undone). Per-event outbox keys are still worth
building — as hardening, not as the first fix. §12.1 carries the corrected description.

**`delivered · shown` (finding 5).** The mechanism the review assumed was missing exists: the
service worker POSTs `d.ack` (an encrypted `/api/push/seen?token=…`) after
`showNotification()`, and `canaryStateFor()` uses that receipt for the masthead. What is broken
is narrower and worse for the log: `outboxStatus()` copies `key, kind, dest, announce, state,
createdAt, at, reason` onto each log entry and **drops `ack`**, while `render.js` prints
`delivered · shown` only when `e.ack === 'shown'`. In production that branch is unreachable, so
every sent entry reads `delivered · unconfirmed` even when the phone acknowledged it. The tests
pass because their fixtures set `ack` directly.

So the review's fix ("render accepted until a receipt proves shown") is already half-built and
the page errs the other way. The smallest honest change is the join sketched in §17.7: the
receipt is device-level and carries no event key today, so `outboxStatus()` cannot match a
receipt to an entry on its own — matching by time would let one acknowledgement confirm every
earlier send. The alternative is to delete the `shown` branch and report device-level
confirmation only, which is what the masthead canary already does. The current code is neither
claim.

**`sold out` (finding 3).** Right that `0` is the GoWild bucket, not the aircraft; wrong that
the packet contradicts itself. `left` vs `sold out` (§6.1) is which alert fires when a *watched
departure passes*; the `sold out` badge (§4.1) is the seat count on a row that is still ahead.
Both are consistent — and both would read better as **`0 GoWild left`** (or `GoWild closed`)
than `sold out`. That change is not made in this copy: it touches `render.js`, the Android skin
and the sold-out fixtures, and is listed as an item below.

**`leave by` (finding 4).** Shipped on every row as departure minus `AIRPORT_BUFFER_MIN`
(`src/board.js:29`), which is **120 minutes**, not the 80 the review assumed. The point stands
anyway: "leave by" reads as traffic- and TSA-aware, and a fixed two-hour subtraction is neither.
`docs/questions-for-review.md` §5 listed it as "considered and not built", which was stale; that
is corrected, and the label itself is an item below.

### 16.4 Findings 6–8: one accepted, two not

**The silent dual-scheduler death (finding 6).** Wrong as stated — and chasing it exposed a
contradiction in the code's own intent. Two independent notices already exist:

- `maybeStaleAlert()` on every token-page render and on `GET /api/board`: past the 3-hour
  ceiling, with a device enrolled and the 6-hour dedupe clear, it sends *"collector silent Nh"*.
- The **health tier inside `scheduled()`**: every cron tick, `runPolicy` calls
  `isDegraded(lastSuccess, lastDispatch)` and past 90 minutes with no success and no dispatch
  sends *"GoWild health: trigger degraded"*, deduped by fingerprint so it is one push per
  transition.

So a GitHub-only stall, with Cloudflare alive and a device enrolled, does alert without anyone
opening the page. The residual is narrower and worse: `isDegraded` treats a recent **dispatch**
as recovery, which contradicts that module's own comment ("a dispatch that queued a run that
never started is not recovery"). A workflow that accepts `workflow_dispatch` but never starts a
run — disabled workflow, exhausted minutes, a bad `ref` — therefore looks healthy forever. That
is §16.8 item 8. A total Cloudflare outage still cannot alert, because nothing is left running
to send it; no code change fixes that one.

**Removing GitHub's recovery cron (finding 8).** Declined this round, on evidence: the Cron
Trigger is already configured (`[triggers] crons = ["*/15 * * * *"]`), but whether
`GH_DISPATCH_TOKEN` is set on the live Worker cannot be established from this packet, and
`maybeDispatch()` is a documented no-op without it. Removing the in-GitHub fallback before the
out-of-GitHub path is measured would leave zero recovery. The measurement is cheap because
`GET /api/dispatch` already reports `dispatched` and the reason; a week of daily curls decides
it.

**The schema canary (finding 7).** Accepted, with one correction: a renamed seat field does not
blank a row silently — `normalizeSeats` returns `null` and the page prints `seats n/a`, a
visible tell. The canary is still right, because `n/a` on every row for three ticks is a schema
change nobody is told about. The proposed rule (warn when `seats === null` on 100% of rows for
three consecutive sweeps, or `durationMinutes()` fails on any row) is the version to build.

### 16.5 The log coalescing already shipped

The review asks to ship it "as a standalone data-only change" first. It shipped on 2026-11-13:
`render.js` groups by `day|dest|kind|state`, four active groups plus thirty archived, each with
a count and an expandable trail. The 64-row day that motivated it is the measurement in the
code's own comment. There is nothing left to sequence before the design choice.

### 16.6 The next 10× idea: the inputs already exist

The scarcity/release-window hint is the strongest item in the review and cheaper than it
estimates, because the data is already stored:

| Input | Where | Bound |
|---|---|---|
| first sighting of a (route, date, flight) | `state.firstSeen` | 800 keys |
| every itinerary, including the pre-flip standard fare | `state.fares` | 21-day window |
| digest transitions | `state.history` | capped |
| release-time model, already computed | `src/timing.mjs` (`releaseTiming`, `MIN_SAMPLES = 10`) | per route |
| weekday departure pattern | `src/schedule.mjs`, `src/frequency.js` | matrix |

So the proof-of-concept is a read-only report over one snapshot, not a new collection path — and
the honesty rule is already implemented: `timing.mjs` refuses to print an hour below ten
samples and states the shortfall (fare mechanics keeps its own, smaller gate — `MIN_SAMPLES = 3`
in `pricing.mjs` — for a different claim). The review's `n ≥ 5` sits between the two; pick one
per statistic and say which. Survival ("lasts ~3.5 h") is the
genuinely new statistic: `firstSeen` gives the start, `history` gives the disappearance or Peak
flip, and the two are not currently joined.

### 16.7 Where the files the review asked for are

`project/` in this packet's repository is the verbatim source, not an excerpt. The files named,
plus the two that settle the race and the log, and what each is for:

| File | Read | For |
|---|---|---|
| `project/collector/parse.mjs` | `classifyFailure` (line 113), `normalizeSeats`, `durationMinutes` | the "nothing parsed" gate and the field shapes |
| `project/.github/workflows/sweep.yml` | the two cron entries, the recovery gate, `BUDGET=28` | the 28-request burst and the in-GitHub fallback |
| `project/src/index.js` | `boardAuthorized`/`ingestAuthorized`, `handleIngest`, `maybeStaleAlert`, `scheduled()` (line 1028) | findings 1 and 6 |
| `project/src/outbox.mjs` | `outboxKey`, `enqueueEntries`, `sweepOutbox`, `outboxStatus` | finding 2 and the dropped `ack` in finding 5 |
| `project/src/render.js` | 295–330 (grouping), 528–545 (seats, leave-by) | findings 3, 4, 5, 9 |

§17 carries the excerpts that settle most of this from the document alone. If a full file is
needed, ask for one at a time; `render.js` alone is 2,137 lines. `docs/code-map.md` says which
file answers which question, and which of the bundled code packets is a pinned snapshot.

### 16.8 Still open in the code

Not done in this copy, in the order they are worth doing:

1. **`ack` on the log entry** — decided: delete the `shown` branch and let the canary carry
   device confirmation, but keep the qualifier (`delivered · unconfirmed`) instead of printing a
   bare `delivered`, which is the claim §6.3 forbids. Two tests and three fixtures assert the
   old string: `docs/round-3-summary.md`.
2. **`0 GoWild left`** instead of `sold out` — renderer, Android skin, fixtures, tests.
3. **"leave by" label** — `−120m: 05:10` or a user-set buffer, instead of an imperative.
4. **Query-token removal** — after the docs use the header everywhere, delete the
   `searchParams.get('token')` fallbacks; the deprecation header is already in place. **Blocked
   on the service worker**: its receipt URL is the only credential it holds, so `/api/push/seen`
   must keep the query form (or carry the token as its own payload field) before the rest goes.
5. **Schema canary** — the 3-sweep field-presence warning from 16.4.
6. **Split the watch record** — settings and observation in separate keys, which removes the
   phone-vs-ingest overwrite without a database.
7. **`AGENTS.md` I4** — 14 → 28, or the budget back to 14. One of the two.
8. **`isDegraded` accepts a dispatch as recovery** — decided: keep a 15-minute grace window
   anchored on the first unanswered dispatch. This requires migrating `dispatch:last` from a
   bare timestamp to an object, and updating both `Number()` readers and `test/dispatch.mjs` —
   see `docs/round-3-summary.md` for why the migration is the risky part.
9. **Sort log groups by severity** — `dead > retrying > expired > delivered` inside each day;
   the grouping key stays `day|dest|kind|state`.
10. **Banner stack** — a full-width `.banner-stack` under the one-line masthead in B · Thumb,
    rather than wrapping banners into the masthead.
11. **`gone` cause** — one event, three causes (`above $50`, `no GoWild seats`, `no flights`).
    Requires `state.sweeps`-derived fields in `observe()`, which sees only filtered rows today.

---

## 17. Code appendix — what the coding actually looks like

This section exists because the reviewer cannot open the repository, and prose about a codebase
is not the codebase. Six excerpts follow, chosen because each shows a different muscle, not
because they are pretty. **The comments are the code's own** — including the measurements and
dates — not annotations written for this packet, because the comment style is part of what is
being shown.

Nothing here is sensitive: no token, key, hostname, cookie or endpoint appears, and `project/`
already carries every line verbatim. Excerpts are elided with `// …` where a block continues.

### 17.1 The house style, in five rules

1. **Zero runtime dependencies.** No framework, no bundler, no build step, no TypeScript. Web
   Push is implemented from the RFCs over WebCrypto rather than pulled from npm (17.2).
2. **Every non-obvious line carries the failure that produced it, with a date.** "Measured on the
   S23, 2026-11-13" is a comment style, and it is why the file reads as a log of mistakes rather
   than a description of features.
3. **The boundary enforces the invariant, not the caller.** The collector refuses to write a
   failed sweep; the Worker refuses it *again* at the write endpoint (17.3).
4. **Side paths return `{ ok: false, reason }`; they never throw into the path that matters.**
   A push provider having a bad day must not be able to cost the snapshot that paid for it.
5. **`null`, `0` and "unknown" are three different values, everywhere.** A sold-out row keeps
   `0`; an unread seat field is `null` and prints `seats n/a`; neither becomes `undefined` (17.4).

The tests are plain Node scripts (`assert` + a `check()` wrapper) collected by `test/all.mjs`:
27 suites, no test framework to configure, and no mocking library — the push suite decrypts what
the Worker encrypts, and the page suite runs `new Function()` on the emitted client script
(17.6).

### 17.2 Exhibit A — RFC 8291 and 8292 by hand, with the bug that proved it

This is the hardest code in the project and the one worth reading first: `src/push.mjs`, 333
lines, no dependency, encrypting to the device's own key so that a board link can ride inside a
notification.

```js
// project/src/push.mjs
// RFC 8291 section 3.4, then RFC 8188's single-record framing.
export async function encryptPayload(payload, p256dh, auth, salt = null) {
  const uaPub = fromB64u(p256dh);
  const authSecret = fromB64u(auth);
  if (uaPub.length !== 65) throw new Error('bad p256dh length');
  if (!authSecret.length) throw new Error('missing auth secret');
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const keyInfo = concat(enc.encode('WebPush: info'), new Uint8Array([0]), uaPub, asPub);
  const ikm = await hkdf(shared, authSecret, keyInfo, 32);
  const s = salt || crypto.getRandomValues(new Uint8Array(16));
  // The info is the label followed by ONE zero octet. The trailing 0x01 of RFC 8188's
  // HKDF-Expand(info, L) is the block counter, and WebCrypto appends it itself -- adding
  // it here produced a key Chrome could not decrypt, and Chrome drops such a message
  // without a word: measured on the S23, 2026-11-13, where a payload push vanished and a
  // body-less push to the same subscription arrived normally.
  const cek = await hkdf(ikm, s, concat(enc.encode('Content-Encoding: aes128gcm'), new Uint8Array([0])), 16);
  const nonce = await hkdf(ikm, s, concat(enc.encode('Content-Encoding: nonce'), new Uint8Array([0])), 12);
  const cekKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const plaintext = concat(enc.encode(JSON.stringify(payload)), new Uint8Array([2]));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, cekKey, plaintext),
  );
  const rs = 4096;
  const header = concat(
    s,
    new Uint8Array([(rs >>> 24) & 255, (rs >>> 16) & 255, (rs >>> 8) & 255, rs & 255]),
    new Uint8Array([asPub.length]),
    asPub,
  );
  return concat(header, ct);
}
```

Two things this exhibit is meant to show beyond the crypto: the comment records the exact
failure mode (`Chrome drops such a message without a word`) and the measurement that localized
it (a payload push vanished while a body-less push to the same subscription arrived), and the
`sendEmpty()` path next to it exists only so the Worker can tell *"the push service never
delivered"* from *"Chrome delivered something it could not decrypt"* — two failures that look
identical from a `201`.

### 17.3 Exhibit B — the write boundary, twice

```js
// project/src/index.js
// Constant-time compare: the ingest token must not be probeable by timing.
function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a.length || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// … and, in the same handler, refusing to let a failed sweep erase a good board:
if (!payload.sweeps.some((s) => s && s.ok === true)) {
  return json(
    { ok: false, state: 'no-usable-sweep', message: 'Refusing to overwrite the board with a failed sweep.' },
    409,
  );
}
```

The invariant is stated in `project/AGENTS.md` (I2), enforced in the collector, and then
enforced *again* here — because the second check is the one a collector bug cannot get past.

### 17.4 Exhibit C — normalizing a payload that was never designed for this

```js
// project/collector/parse.mjs
// goWildFareSeatsRemaining is either null or a string like "3 Seats Left!".
// It is never a plain number, so naive rendering would show "undefined".
export function normalizeSeats(value) {
  // 0 is a fact (sold out) and must survive; only negatives and jokes are nulled.
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === 'string') {
    const m = value.match(/\d+/);
    if (m) return Number(m[0]);
  }
  return null;
}

// Why did a whole sweep fail? The distinct signatures matter because they need
// different human responses: a blocked sweep means wait, a 404-everywhere sweep
// means the session cookie expired and the user must replace it.
export function classifyFailure(sweeps) {
  if (!Array.isArray(sweeps) || !sweeps.length) return 'error';
  const ok = sweeps.filter((s) => s.ok).length;
  if (ok > 0) return null;
  const blocked = sweeps.filter((s) => s.blocked).length;
  if (blocked === sweeps.length) return 'blocked';
  if (sweeps.filter((s) => s.notServed).length === sweeps.length) return 'profile';
  const notFound = sweeps.filter((s) => s.reason === 'not-found').length;
  if (notFound === sweeps.length) return 'auth';
  if (notFound > sweeps.length / 2) return 'auth';
  return 'error';
}
```

The rule that keeps this tractable: **upstream shapes stop at `parse.mjs`.** `board.js` and
`render.js` never see a Frontier field, so a rename upstream cannot leak into the UI as a
rendering bug — it can only produce a status that says what happened.

### 17.5 Exhibit D — the retry ladder, and where it stops

```js
// project/src/outbox.mjs
export function backoffMs(attempts) {
  const n = Math.max(1, Number(attempts) || 1);
  return Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (n - 1));
}

// Same classification the immediate retry uses, applied to a reason string rather
// than a status: a permanent 4xx must not be retried into a loop, and a network
// error (no status at all) is exactly what a retry is for.
export function retryableReason(reason) {
  const m = /HTTP\s+(\d{3})/i.exec(String(reason == null ? '' : reason));
  if (!m) return true;
  const status = Number(m[1]);
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

// … in sweepOutbox(), the decision:
e.attempts = Number(e.attempts || 0) + 1;
e.lastReason = failed.map((f) => `${f.channel}: ${f.reason}`).join('; ');
const permanent = failed.every((f) => !retryableReason(f.reason));
if (e.attempts >= MAX_ATTEMPTS || permanent) {
  e.state = 'dead';
  e.deadAt = now;
  out.dead += 1;
} else {
  e.nextAt = now + backoffMs(e.attempts);
}
```

`dead` is a tombstone, not a deletion: the event must never be re-queued, and the board must be
able to say *"watch delivery failing"* with the provider's own reason. That is the whole reason
the outbox exists instead of a fire-and-forget POST.

### 17.6 Exhibit E — two tests that assert what markup cannot

```js
// project/test/stress.mjs
// The bug this guards against: the client script is emitted from a template
// literal, so a \r\n written as an escape collapses into a real line break
// inside a string literal. The page still renders perfectly — only pin, calendar
// export and the PWA wiring die, with one console exception nobody sees. Every
// HTML assertion passed while the feature was completely dead.
check('the delivered page ships a client script that actually parses', () => {
  const html = renderPage(buildBoard(state), state, [], Date.now());
  const m = /<script>([\s\S]*?)<\/script>/.exec(html);
  assert.ok(m, 'the page must carry its client script');
  assert.doesNotThrow(() => new Function(m[1]), 'a syntax error here silently kills pin and calendar export');
});
```

```js
// project/test/channel.mjs
// No new vocabulary: every state label must be the existing family plus the one
// acknowledgement suffix. A separate word ("acknowledged", "verified") would be a
// second scale the reader has to learn.
const labels = [...mixed.matchAll(/class="evstate[^"]*">([^<]+)</g)].map((m) => m[1]);
ok(
  labels.every((t) => /^(delivered( \u00b7 (shown|unconfirmed))?|retrying|dead|expired)$/.test(t)),
  'the ack extends delivered/retrying/dead/expired rather than inventing a tier: ' + labels.join(' | '),
);
```

The second one is the kind of assertion this codebase leans on: not "does it contain the
string" but "is every label in one closed set" — a vocabulary test, because two scales for one
fact is the honesty failure that is hardest to see.

### 17.7 Exhibit F — what a change looks like here

§16.8's first open item is the `ack` join, and it is a useful specimen: the first version of
this packet called it "one line", which was wrong, because the receipt is device-level and
carries no event key. The honest change is four small edits, sketched below — **proposed, not
applied**:

```diff
# 1. the receipt carries the event it is about (src/watch.mjs, appPushPayload)
-    ack: token ? `/api/push/seen?token=${encodeURIComponent(token)}` : null,
+    ack: token ? `/api/push/seen?token=${encodeURIComponent(token)}&ev=${encodeURIComponent(focus || '')}` : null,

# 2. the route passes it (src/index.js, /api/push/seen)
-    const res = await recordSeen(env, url.searchParams.get('at') || now, now);
+    const res = await recordSeen(env, url.searchParams.get('at') || now, now, url.searchParams.get('ev') || '');

# 3. the store keeps it (src/push.mjs, recordSeen)
-export async function recordSeen(env, at, now = Date.now()) {
+export async function recordSeen(env, at, now = Date.now(), ev = '') {
-  await kv.put(SEEN_KEY, JSON.stringify({ at: t }));
+  await kv.put(SEEN_KEY, JSON.stringify({ at: t, ev: String(ev || '') || null }));

# 4. the log joins by key, never by time (src/outbox.mjs, outboxStatus)
+  const seen = await readSeen(env);   // two lines, beside readOutbox()
+  // …
+      ack: seen && seen.ev && seen.ev === e.key ? 'shown' : null,
```

Step 4 is the one to get right: matching on the key is a claim about *that* event; matching on
time alone would let one acknowledgement confirm every earlier send, which is the same class of
lie the log exists to prevent. The alternative — deleting the `shown` branch and letting the
masthead canary speak for the device — is smaller and defensible, and it is what the code does
today, unlabelled.

### 17.8 The shape of the whole thing, and where to start

| File | Lines | What it is |
|---|---|---|
| `src/render.js` | 2,137 | the entire page: one template literal, one client script |
| `src/index.js` | 1,045 | the Worker router, token gates, routes, cron handler |
| `collector/collect.mjs` | 894 | Playwright sweep, rotation, merge, write |
| `src/outbox.mjs` | 358 | delivery state machine and tombstones |
| `src/push.mjs` | 333 | VAPID, aes128gcm, subscriptions, canary |
| `src/board.js` | 315 | the status machine (never sees an upstream field) |
| `collector/parse.mjs` | 297 | upstream → normalized rows; the failure classifier |
| `test/` | ~6,200 | 27 suites via `test/all.mjs`, plain `assert`, no framework |

A 20-minute reading order, if the packet's questions are the goal rather than a full audit:

1. `collector/parse.mjs` — what the upstream actually is, and how it is tamed.
2. `src/board.js` — the status machine; every empty-state rule lives here.
3. `src/outbox.mjs` — the delivery promises, including where they are allowed to fail.
4. `src/index.js` — token split, write boundary, `maybeStaleAlert`, `scheduled()`.
5. `src/render.js` — only `rowHtml`, the log block and the failure cards.
6. `test/shapes.mjs` + `test/channel.mjs` — what "tested" means in this project.

**What this code is not**, stated plainly so the review can calibrate: it is not typed, not
modular beyond `src/`, not multi-user, and not defensive against a hostile client (the token is
the whole authorisation model). Its defensive effort is spent in one direction — never showing a
confident wrong answer — and that is a deliberate bet about a single reader on a phone at a
gate, not an accident of skill.
