# RDU GoWild Board — UI review brief

Everything a reviewer needs to judge this interface without access to the repo, the
phone, or the author. Read this first; the code appendix files are listed at the end.

---

## 1. What the thing is, in one paragraph

A personal, single-user web page that lists every **Frontier GoWild** departure from
**Raleigh–Durham (RDU)** for **today and tomorrow** whose **estimated all-in fare is
$50.00 or less**, plus the machinery that notifies its one owner when a watched flight
opens, sells out, gets cheaper, or is about to leave. It costs $0 to run (Cloudflare
Workers free tier, one KV namespace, public GitHub Actions), it is read on one Android
phone (Samsung S23, 412 CSS px wide), and it is never sold, published, or shared.

Three properties are graded, and they outrank any aesthetic judgement:

1. **It works** — the page always states something true, even when the collector is dead.
2. **It costs $0** — no paid tier, no card, no third-party API key.
3. **A silent failure is impossible** — a notifier that cannot notify must look broken
   on the page, not serene.

Live: `https://rdu-gowild-board.YOUR-SUBDOMAIN.workers.dev` (`/rdu` is the public board,
`/s/<TOKEN>` is the owner's token page, which also enables watches).

## 2. Who reads it, and when

One person, on a phone, often standing in an airport or on the way to one, with about
five seconds of patience. The questions they arrive with, in priority order:

1. **What is the move right now?** Cheapest bookable departure, and can I make it?
2. **Is this number still true?** When was it checked, and is any route stale?
3. **Did anything happen since I last looked?** A watch fired, a fare dropped, a flight
   sold out.
4. **Why is there nothing here?** Empty, above the ceiling, peak date, blocked, no data.
5. **What is this thing learning?** When seats tend to appear, whether a route is stable.
6. **Can I be told next time?** Arm a watch, and confirm the channel actually rings.

The page is a **document**, not an app shell: one URL, one scroll, browser back works,
state lives in the URL (token path, `?focus=`) or in `localStorage` (pins) only.

## 3. Hard invariants (do not design these away)

1. **An empty grid is a forbidden state.** Every date with no rows renders an explicit
   reason card (blocked / error / peak / no-flights / no-GoWild / folded). Never blank,
   never "no flights available".
2. **Never present a price as verified.** Frontier returns one scalar with no tax or fee
   breakdown, so every price is labelled **"est. all-in"**. Never `$0.01`, `$NaN`,
   `$undefined`, `-1`.
3. **A deaf notifier must be visible as one.** Zero enrolled devices while a watch or a
   log entry exists draws a banner. There is exactly **one** enrol button in the
   document, shared by every surface that needs it.
4. **One implementation per behaviour.** The enrol control, the focus-arrival handler,
   and the update-entry tap are each single functions; tests assert the count.
5. **No external requests.** No webfonts, no CDN, no analytics, no images fetched. All
   icons are text glyphs or inline SVG; the PWA icons are base64 in `src/pwa-icons.mjs`.
6. **412 px first.** No horizontal scroll. The page is checked by rendering exactly as
   the Worker would and screenshotting at 412×915 @2x.
7. **Dark only, by design.** The visual identity is a dark "record sleeve over a
   departure board". There is no light theme and no theme switch.

## 4. Architecture, and why it is shaped like this

```
GitHub Actions cron (*/15, plus a 5,20,35,50 recovery entry)
        │  sequential, 2–5 s jitter, exactly one process
        ▼
Playwright Chromium ── 7 routes × 2 dates = 14 requests per tick
        │                (a rotating half; every route re-checked every 30 min)
        ▼
POST /api/ingest  ──►  KV key "state"   (one write per sweep)
                            │
                            ├──► /s/<TOKEN>   the page (this review)
                            └──► /api/board   JSON
```

Frontier blocks non-browser clients with DataDome client fingerprinting (measured: a
valid session cookie replayed from Node still gets a challenge page; headless Chromium
succeeds). That single fact dictates the split: a browser somewhere else does the
collecting, the Worker only reads KV and renders.

**Notification path.** The page is a PWA (installable, own service worker). Web Push
with no dependency: VAPID ES256 + aes128gcm, implemented in `src/push.mjs`. A watch is
stored in KV (`w:<profile>:<DEST>`). On ingest, `evaluateWatches()` compares the new
sweep against the baseline and produces events; events are written to an **outbox** in
KV, which delivers them with 5 attempts and 1/2/4/8-minute backoff, then tombstones
them as `dead`. The page renders that outbox as the **Updates** log. A 201 from the
push service means *accepted*, never *shown* — so the phone acknowledges display via
`/api/push/seen`, and the log distinguishes `delivered · shown` from
`delivered · unconfirmed`. ntfy was retired on 2026-11-13: this app is now the only
notification face, which is why the log is a primary surface rather than a footer.

**Freshness model.** A rotating sweep means half the routes are re-asked per tick, so
the snapshot's age and a route's age are different claims; both are tracked
(`state.coverage`). A carried row (kept from a previous sweep because this tick did not
ask that route) is a third claim and is stated in words. Stale is not a metaphor here;
every freshness statement names what it is measuring.

## 5. The current screen, in document order

Measured at 412 px on a fixture with 64 log entries, 2 watches, a ledger, and a stale
snapshot: **1327 px tall** (it was 2166 px before the density pass described in §8).
Order below matches the DOM exactly.

```
┌──────────────────────────────── 412 px ─┐
│ ▪ FRONTIER GOWILD        updated 6m ago │  masthead: kicker + stamp
│ RDU │ GOWILD                            │  display, 38–58 px
│ EST. ALL-IN ≤ $50.00 | 14 ROUTES | READ │  strap
├─────────────────────────────────────────┤
│ 64 UPDATES TODAY  BOARD  NOTES  1 device│  doors + channel state
├─────────────────────────────────────────┤
│ ▌THAT DAY HAS FLOWN                     │  alerts, conditional,
│ ▌ 102 departures on … already left …    │  stacked above the answer
├─────────────────────────────────────────┤
│ BEST MOVE                    Fri, Nov 13│  the answer
│ 10:12 AM DETROIT DTW            $15.41  │  one real row
│          12:07 PM 1h 55m NONSTOP EST.   │
│          3 seats left  leave by 8:12 AM │
│          WATCHING PIN DTW CALENDAR  SEA │
│ all 14 routes checked within the hour   │  freshness ruling
├─────────────────────────────────────────┤
│ UPDATES      64 TODAY      to the board │  the log, second surface
│ 64 in the last 24 hours · 1 never …     │
│ TODAY                                   │
│ DTW opened            15:02 DELIVERED·S │  4 always open
│ …                                       │
│ + OLDER UPDATES                         │  30 more, one tap
│ Notifications are blocked … [ENABLE]    │  enrol box (shared)
├─────────────────────────────────────────┤
│ WATCHING [DTW every date PUSH stop]     │  standing questions
│ Alerts: push · email, text not set up   │
├─────────────────────────────────────────┤
│ + PROJECTED LEGS · 2 ROUTES OVER 14 DAYS│  study, folded
├─────────────────────────────────────────┤
│ FIND [ Detroit · Dallas/Fort Worth ]    │
│ 38 departures on this board             │
│ + ORIGINS · RDU ONLY                    │  why other airports
├─────────────────────────────────────────┤
│ 01  FRI, NOV 13       checked ≤ 12 min #│  date panel, sticky head
│ TODAY · 1 OPTION · FROM $15.41          │
│ 10:12 AM DETROIT DTW            $15.41  │  rows: time/itinerary/fare
│ …            (14 panels in total)       │
└─────────────────────────────────────────┘
```

### 5.1 Masthead
A record-sleeve lockup over a departure board.

- Kicker: small acid square + `FRONTIER GOWILD` (mono, 8.5 px, letterspaced).
- Right: the **stamp** — `updated 11 min ago`, or `updated 11 min ago · oldest fare
  updated 13 min ago` when a route is older than the snapshot. Amber when stale. This
  is the only place the exact age is printed.
- `RDU | GOWILD` — display face, 38–58 px, the origin in bone, a hairline bar, `GoWild`
  in acid.
- Strap: `EST. ALL-IN ≤ $50.00 | 14 ROUTES | READ-ONLY` (mono, 8.5 px, vertical rules).

### 5.2 The deaf-notifier banner (conditional)
Drawn only when `devices === 0` **and** something is waiting (a log entry exists or a
watch is armed). Never drawn when healthy-and-enrolled.

> `No device enrolled — nothing can notify you.` (bad ink, left border 3 px)
> then the shared enrol box: status line, `Enable app notifications`, and — once
> enrolled — `Check now` with a result line.

### 5.3 Nav line (the "doors")
One flex row directly under the masthead, bordered top and bottom:

`64 UPDATES TODAY` (link to `#updates`) · `BOARD` (link to `#rows`) · `NOTES` (link to
`#notes`) · then the channel state: `1 device · delivered 9 min ago`, or
`no device enrolled — updates land nowhere` (bad ink), or `channel: not reported`.

The update count and the channel state are the two things worth knowing before you
scroll. When the deaf banner is drawn, the channel span is suppressed here so the fact
is stated once.

### 5.4 Alert banners (conditional, above the answer)
Each is a bordered block with a mono micro-caps title and one sentence of body copy.
They stack, in this order, and any of them can be the only thing on the page:

| Condition | Title | Body |
|---|---|---|
| Cookie expired | `Session expired — cookie needs replacing` | a `<code>` line with the exact command |
| Bot-blocked | `Collector blocked by Frontier bot protection` | detail + "the board below is the last good sweep" |
| Partial sweep | `Partial sweep` | the detail string |
| Any other collector error | `Collector error` | the detail string |
| A requested day has flown | `That day has flown` | `102 departures on 2026-11-03, 2026-11-04 already left, so they are not offered. Everything below is still ahead.` |
| Nothing written yet | `No data yet` | "The collector has not written a snapshot. This is not \"no flights\" — it is a missing run." |
| Snapshot stale | `Data is stale` | `updated 251h 36m ago — collector may have stopped.` |
| Outbox retrying | `Watch delivery retrying` | N notifications not delivered, the reason, next attempt time, "The event is held, not lost." |
| Outbox dead | `Watch delivery failing` | N could not be delivered after every retry, reason, "The watch is still armed; that event will not be retried." |

### 5.5 Best move (the answer)
A bordered card, above everything else that is not an alert.

- Roof: `BEST MOVE` (acid mono caps) and the pick's date (`Fri, Nov 13`).
- Body: **one real row**, the cheapest bookable departure, rendered by the same
  `rowHtml()` as the board (same data attributes, same controls) so it cannot drift
  from the list it summarises.
- Floor: a freshness **ruling** in mono 8.5 px — `all 14 routes checked within the hour`,
  or `13 rows carried from 03:14 ET — not re-checked this hour`, or
  `2 routes never answered a sweep — coverage is incomplete`, or
  `the last full check failed — treat every fare here as thin`, or
  `oldest route reading is 6h 40m old (PHL) — treat this board as thin`.

### 5.6 Updates (the log, second surface)
`UPDATES` + `64 TODAY` + a right-aligned `to the board` link, then one explanatory line
(`64 in the last 24 hours · 1 never arrived. Times are ET. Tap an update to find the
flight it is about.`), then **day groups** (`TODAY`, `YESTERDAY`, or a dated header).

An entry is one line: `DTW` `opened` `15:02` `DELIVERED · SHOWN`, where:

- destination is bold, kind is inked by meaning (opened → acid, sold out → bad,
  cheaper → acid, departing soon → warn, briefing/health → dim);
- the state suffix extends the existing ladder (`delivered`, `delivered · shown`,
  `delivered · unconfirmed`, `retrying`, `dead`, `expired`) rather than inventing a new
  scale;
- a non-delivered entry prints its reason underneath (`push: HTTP 429`);
- tapped, it scrolls the board to that row and lights it (`.is-focus`).

The always-open window is **4** entries; the next **30** sit behind `Older updates`, day
grouped, with a line saying how many of how many. Below that, the **enrol box** (status
line, `Enable app notifications`, `Check now`, result line) — unless the banner already
carries it.

### 5.7 Per-route coverage line (conditional)
One mono line, only when a route is ≥ 60 min old or has never answered:
`oldest route reading 6h 40m old (PHL) · 3 routes never answered a sweep`.

### 5.8 Watching (the standing questions)
`WATCHING` + chips (`DTW` `every date` `PUSH` `stop`) + a line naming the wired channels
(`Alerts: push · email, text not set up`). When nothing is armed: one sentence telling
you to tap **Watch** on a departure, plus the same channel line.

### 5.9 Projected legs (collapsed by default)
`PROJECTED LEGS · 2 ROUTES OVER 14 DAYS` with a `+`. Open, it explains that a
projection is a pattern, not a ticket, then per route: the two most frequent departure
times, each inked by evidence (`established` / `repeated` / `single sighting · seen 1× in
14 days`), and `Arm a watch on DTW`.

### 5.10 Find + origins
`FIND` + a search input (placeholder names two real cities) + `38 departures on this
board`. Below, collapsed: `ORIGINS · RDU ONLY`, which opens to the origin chips
(`RDU` current, `LGA available later`, `PHL available later`) and one sentence saying why
the others are not scheduled.

### 5.11 Pin bar (conditional)
Only in pinned mode: `PINNED  MCO · ATL  clear`. Pins are `localStorage`, and pinned
rows stay at full opacity while the rest dim to 30 %.

### 5.12 Date panels (the board)
Per date, a bordered panel with a **sticky header**: index (`01`), `FRI, NOV 13`, a
sub-line (`TODAY · 1 OPTION · FROM $15.41`), an age chip (`checked ≤ 12 min`), and a `#`
permalink.

A row is a three-column grid — **time rail / itinerary / fare**:

```
10:12 AM   DETROIT  DTW                        $15.41
           12:07 PM  1h 55m  NONSTOP           EST. ALL-IN
           3 seats left  leave by 8:12 AM     checked ≤ 12 min
           WATCHING  PIN DTW  CALENDAR        SEARCH ↗
```

Badges: `NONSTOP` (acid outline), `1 stop` (dim), `LOWEST FARE` (acid), `sold out`
(bad), `seats n/a` (faint), `leave by …` (`· leave now` in warn when tight). Actions are
underline-only mono caps. The fare column ends with `SEARCH ↗`, a link to Frontier's own
search for that date (read-only handoff: the human books there).

An empty date is never blank: a **state card** with an icon and a title (`Blocked`,
`Collector error for this date`, `No Frontier departures from RDU on this date`,
`N GoWild departures still ahead, all above $50.00`, `N departures, but Frontier released
no GoWild seats`), one sentence, and a hint.

### 5.13 Liner notes (collapsed)
`LINER NOTES` then five `<details>` rows, each a mono caps summary with a `+`:
`WEEKLY SCHEDULE: 2 DATES ACROSS 1 WEEK`, `BOOKABILITY: 2 DAYS OBSERVED`,
`WHEN SEATS APPEAR`, `HOW THE GOWILD FARE BEHAVES · 195 ITINERARIES TRACKED`,
`WEEKDAY OPENING HISTORY`. Inside: tables with denominators, and copy that refuses to
claim a pattern below its sample floor.

### 5.14 Footer
Three lines of mono 9 px: prices are estimated all-in with no fee breakdown; the
ceiling, route count and peak-charge label; sweep mode (half-sweep / quarantined
routes); "Read-only. Never touches booking or payment."

### 5.15 The sheet (watch arming)
A bottom sheet, not a page: title `Watch DTW`, `close`; one sentence on when alerts fire;
scope chips (`This date only` / `Every date, until stopped`); channel chips
(`phone push` / `email` / `text`, each either selectable or disabled with its reason);
a line naming what is off and why; then `Start watching` / `Stop watching` / `Cancel`.

### 5.16 Arrival from a notification
A push carries `?focus=<date>|<HH:MM>|<DEST>`. On load, the page lights the matching log
entry (`.ev-active`) and scrolls the matching row to centre (`.is-focus`). A tap on a log
entry goes through the same function. Nothing is fetched; both are already in the DOM.

## 6. The visual system

**Tokens.** `--ink #0a0a09` · `--ink-2 #111110` · `--ink-3 #191917` ·
`--bone #f4f0e5` · `--bone-2 #c9c3b6` · `--dim #8d877a` · `--faint #5d5950` ·
`--rule #26241f` · `--rule-2 #3a362f` · `--acid #d9f24d` · `--warn #f0ad3c` ·
`--bad #ff5c3d`. One hue is reserved: acid means *live, cheap, or actionable*; warn and
bad are states, never decoration. Body sits on a 1 px repeating-gradient "print screen"
for matte stock rather than glass.

**Faces.** Display = `Arial Narrow` for the masthead, date headers and destination names
(uppercase, tight tracking). Sans = Helvetica for sentences. Mono = everything machine:
times, prices, labels, states, counts, chips. The split is deliberate: **if it is a
number or a state, it is mono; if it is a sentence, it is sans; if it is a name, it is
display.**

**Scale, honestly.** Most chrome is 7.5–10 px mono with 0.1–0.24 em tracking; body copy
is 11.5–12.5 px; fares are 17–18 px mono; `h2` is 22–25 px display. That micro-caps
layer is the identity and also the biggest legibility risk on a 412 px screen.

**Structure.** Almost every surface is a box with a 1 px rule, or a full-width band
between two rules. Emphasis comes from a 3 px left border in acid/warn/bad, never from
shadows or radii (radius is 0 everywhere). `[hidden]` is enforced; there are no
animations, no transitions, and no motion of any kind.

## 7. What the page is not

- No tabs, no routes, no client-side rendering, no framework, no build step. One
  template literal emits the whole document, including its own CSS and client script.
- No accounts, no settings screen, no dark/light switch, no language switch.
- No analytics, no error reporting, no service worker caching of the board (the SW
  exists only for push).
- No loading state: the page is server-rendered, so it is either a board or a stated
  failure.

## 8. Recent movement (so a reviewer does not re-propose what was just removed)

The UI grew by accretion: the updates log was promoted to a primary surface (it is the
app's own notification face), then a zero-device banner and an in-app channel test were
added, then retention depth. On 2026-11-13 a density pass measured the same fixture at
**2166 px before, 1327 px after**, by:

- capping the log's always-open window at **4** (archive of 30 one tap behind);
- stating the snapshot age **once** (masthead) instead of three times;
- stating zero-device **once** (banner owns it, nav defers);
- folding `Projected legs` and `Other origins` into single rows;
- naming the destinations in the nav (`Updates · Board · Notes`) and giving them real
  ids — the old "to the board" link pointed at `#rows`, an id that did not exist;
- moving collector/delivery alerts **above** the answer.

Before that, the page's only "door" was dead, and the log could draw 30 near-identical
`DELIVERED · UNCONFIRMED` rows before the first fare.

## 9. Known weaknesses a designer should attack

1. **Micro-type floor.** 7.5–9 px mono caps for labels, states and counts. It is legible
   in a screenshot and questionable in a pocket in daylight.
2. **Too many equal boxes.** Banner, card, log, watch strip, find box, panel — each is a
   bordered rectangle at the same weight, so hierarchy is carried by position rather than
   by form.
3. **The log still repeats itself.** Measured: 64 entries in 24 h for essentially two
   routes. Coalescing is an outbox change, not a rendering one, but the design inherits
   the noise (`64 UPDATES TODAY` reads as 64 separate things).
4. **The masthead is identity-heavy.** Roughly 250 px before anything useful; on a phone
   it is a third of the first screen.
5. **The board is long.** 14 date panels × rows, each with a sticky header and per-row
   controls; the cheapest five are the only ones most visits need.
6. **Two freshness vocabularies.** Snapshot age, route age, carried rows, and the
   decision ruling all speak about time; the wording is disciplined but a reader still
   has to learn four phrases.
7. **The enrol paragraph is long** (five lines of red about Android settings). It is the
   fix instruction for a broken state, so it earns space — but it is the longest prose on
   the page.
8. **No way to see "what changed since last visit"** beyond the log's recency; there is no
   diff, no "new" marker, no unread count that survives a reload (the page reloads itself
   every 60 s).

## 10. What a proposal must respect, and how it will be judged

- Keep: no external requests; 412 px, no horizontal scroll; one implementation per
  behaviour; every empty/failure state named; the price never stated as verified; a
  pushed tap must still land on its row.
- Judged on: **pixels above the answer** (the best-move card should be reachable in one
  screen), **states drawn** (a design that only covers the happy path is incomplete —
  there are ~20 conditional surfaces in §5), **real copy** (this page's voice is plain,
  specific, and refuses to overclaim), and **contrast/legibility at 412 px**.
- A proposal is welcome to restructure the **first screen**; it is not welcome to turn
  the fare board into a tab that must be found.

## 11. Open questions for the reviewer

1. Is the first screen (masthead → doors → alerts → best move) the right hierarchy, or
   should the masthead shrink to a single line so the best move is fully above the fold?
2. The nav line is text, not a tab bar. Would an explicit three-destination control
   (still one document, anchors only) read as clearer, or as chrome the page does not
   need?
3. Can the log be a single summary row that opens on tap, given the page must never hide a
   delivery failure (the failure is also a banner, which may make this safe)?
4. Is there a form for the "reason / state / age" family that reads better than a stack of
   bordered boxes — a table, a ledger, or a single left rule per surface?
5. At 412 px, what is the honest minimum for labels: keep 8 px mono caps, or raise the
   floor and lose some of the "departure board" texture?

## 12. Code appendix — what is in the other two files

| File | Contents |
|---|---|
| `UI-CODE.md` | `src/render.js` in full: the entire document (CSS, HTML, client script), ~2000 lines. This is the UI. |
| `DATA-CODE.md` | `src/routes.js` (ceiling, blackout dates, profiles), `src/board.js` (the `view` the page consumes), `src/outbox.mjs` (log input + delivery states), `src/watch.mjs` (watch/event semantics, push payload), `src/push.mjs` (subscriptions, canary/ack), `src/index.js` (router, `/api/*`, service worker), and `test/updates.mjs` + `test/channel.mjs` (the UI contracts that are pinned by tests). |

Not included, deliberately: `.board-token`, `.dev.vars`, any secret, and the collector
(Playwright), which no design decision depends on.
