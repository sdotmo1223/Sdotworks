# Design and interface

## The design thesis, in one line

The generic look this competes with **comes from default components** — so there are none.
That is true of the web page and literally true of the Android app, which ships no framework
UI at all.

The visual identity is **matte stock, hard rules, hairlines, one signal red**. Money and times
are monospace; cities are condensed. **No border radius, no glow, no frosted glass, no serif.**
It reads like a printed travel sleeve, not a dashboard.

Reference renderings are in `project/docs/design-2026-11-12/`:
`live-baseline.png`, `live-rows.png`, `live-fold.png`, `phone-token-page.png`,
`pin-bar-on-s23.png`, `updates-populated.png`, `pwa-installed-standalone.png`, plus
`project/watch-board.png`, `watch-sheet.png` and `lga-board.png` at the repository root of
`project/`.

## Page anatomy, in reading order

| Band | What it is | Design rule |
|---|---|---|
| **Masthead** | origin, routes, freshness, alert count | freshness is a *claim*: amber past its threshold, never silently green |
| **Best move** | the single row that answers the question | above the fold, always; the grid below is the evidence |
| **Doors** | `Board · Log · Notes` | **anchors, not tabs.** A tab bar over the board would put the fare behind a tap and add a second navigation state |
| **Date chips** | filter to one date in one tap | chips filter; they never navigate |
| **Grid** | every departure under the ceiling | nonstop first, then by departure; each row carries its own evidence |
| **Fold** | the second date, collapsed and labelled | a projection or a carried date is folded, with its caveat *inside* the fold |
| **Log** | the updates stream | same stream as the notifications — one log, not two |
| **Notes** | the study: frequency, timing, ledger | every figure printed with its denominator |

### Row anatomy

```
NONSTOP   ATL  Atlanta     06:30 → 08:36   2h 06m    est. $15.41   [3 Seats Left!]   ⏱ checked 4 min
                                                    leave by 05:10
```

Every row carries: nonstop badge, city + IATA, local departure and arrival (+1 where next-day),
duration, stops, **estimated all-in**, seats (when published), age, and a leave-by estimate. A
carried row says `carried 22:45 ET` instead of a fresh check. A row whose fare is older than
180 minutes **withholds the price** and states when it was last checked.

### The states the page must be able to draw

Full table in `REVIEW-PACKET.md` §8. The rule behind it: **an empty grid is a forbidden
state.** Absence of data must never render as "no flights available". Each non-success state
gets its own ink, its own words, and — where a human can act — the exact command that fixes it
(the session-expired banner prints the `wrangler secret put` line, not just "expired").

## Arrival: `?focus=<event key>`

A push notification opens `/s/<TOKEN>?focus=<key>`, which scrolls to the exact row **and**
lights the log entry that fired it. The page therefore answers *why am I here* without the
notification text having to carry the whole story.

There is exactly **one** `focusRow` implementation, shared by the `?focus=` arrival and the
log-entry tap. `test/updates.mjs` asserts that singularity, because a second implementation
would drift the first time either changed.

## The web page is one document, on purpose

`src/render.js` (~2,100 lines) emits the entire page: HTML, CSS and one small client script. No
framework, no build step, **no external request** — no fonts, no CDN, no analytics. It renders
before any script runs, and it works on one bar of signal.

That is the right *output*. It is not obviously the right *file* — see
`REVIEW-PACKET.md` §12.5 — and the escape bug in §10 of that document is the cost of the shape.

Three client behaviours live in that script and all three have failed silently at least once:

1. **Pin** a row.
2. **Calendar export (`.ics`)** — the only way a fare becomes a plan.
3. **PWA registration + push enrolment.**

All three die if the emitted script does not parse, while the page still looks perfect. Hence
`test/stress.mjs` runs `new Function()` on the emitted script.

## Installability

The manifest carries **PNG 192 and 512** icons, generated from the same artwork as `ICON_SVG`
by `src/pwa-icons.mjs`. An **SVG-only manifest makes Chrome show the install dialog and then
mint nothing** — measured on the phone on 2026-11-12, and why that file exists at all.

Android holds notification permission **per origin**, so the private app (the WebAPK on
`/s/<token>`) can be `allow` while the public `/rdu` app is `ignore`. The board then looks
armed and is silent. The page says which origin it is asking for; **an agent must not change
that OS setting on the owner's behalf.**

## The three blends (unshipped decision)

A review of five externally proposed concepts is in `project/docs/ui-review/BLEND.md`. Its
verdict is the best capsule of the taste here: **take the interaction, do not take the code** —
and then eleven specific reasons the pasted implementations would have broken invariants.

Measured from the rendered sheet at 412 px:

| Draft | First fare at | Frame height | Takes | Keeps | Cost |
|---|---|---|---|---|---|
| **A · Deck** | ~528 px | ~860 px | segmented control as spine, date chips, coalesced log | masthead, cards, doors, deaf banner, ruling line | markup + CSS, one handler |
| **B · Thumb** | ~333 px | ~606 px | bottom dock, one-line masthead, borderless best move, chips | row anatomy, evidence line, log ink | dock padding, `scroll-margin`, z-order |
| **C · Ledger** | ~428 px | ~788 px | hairlines instead of boxes, one body size, ledger log | type system, prices, badges, every state | every surface restyled |

Recommended order in that document: **ship A, then B, hold C** — and do the log coalescing
first, because it is the only item that changes what the page *says*, not how it looks.

### The recessive log

Their best idea, and it is a **data** change, not CSS. `outboxStatus()` returns every entry, so
**64 rows arrive for essentially two routes**. Proposed server-side shape (in `src/outbox.mjs`,
so the page cannot invent it):

```
{ dest, kind, n, firstAt, lastAt, state, reasons: [] }   // one line per dest+kind+state
```

Reads as `DTW · seats opened · 4× today · last 15:02 · delivered · shown`. A group containing a
failure keeps the **worst** state and lists its reason; tapping expands the trail, and the
individual entries stay in the DOM so the state-label assertions still see every state.

## The Android app: theme-is-the-switch

| Theme | Direction | What it is |
|---|---|---|
| **Dark** | `FLAP` | airport split-flap board: clock cells with a crease, condensed cities, amber read-out, one continuous surface |
| **Light** | `GRID` | Swiss railway timetable: no cards, full-bleed hairlines, section index, one signal red, three strict columns |

No switcher is drawn anywhere. The **system theme is the only control**, and flipping it while
the app is open swaps the design live.

**No AndroidX, no AppCompat, no Material, no Compose, no Kotlin, no fonts in the APK.** Every
pixel is drawn with `Canvas` and `Paint` by two classes. The device mapping is logged
(`adb logcat -s gowild` → `resolved design=1 night=true forcedTheme=null`) so the mapping was
*verified* on the device rather than assumed.

Build notes that cost real time:

- **Gradle dies on this laptop** — `Native memory allocation (malloc) failed … Chunk::new` at
  both 1536m and 768m heaps, before compiling a single file, on an 8 GB machine with ~1.2 GB
  free. `build-apk.sh` runs the identical pipeline (`aapt2` → `javac` → `d8` → `zipalign` →
  `apksigner`) in a few hundred MB. The Gradle files are kept and are correct; they are simply
  not the path that works here.
- `javac` must be **JDK 17**. JDK 21 compiles fine and then `d8` throws
  `NullPointerException: String.length() … is null`.
- `aapt2 link` requires `package="…"` in the manifest, so the script writes a build copy and
  leaves the source manifest AGP-clean.
- `--es capture <name>` renders the design to a PNG **in the app's own files** and exits,
  because an external screenshot also captures whatever the owner has floating on screen.

The app ships a **real capture** as its fixture — every fare, city and duration observed,
rebased to today/tomorrow at a 04:00 clock so every row is ahead — and both skins print
**`SAMPLE`** where they report freshness. A bundled snapshot is not a live board, and the app
says so.

## The quiet workspace

A design constraint of a different kind, and a hard rule:

```bash
node android/agent/cli.mjs probe            # read-only, always first
node android/agent/cli.mjs run --app <pkg>  # the app on a private overlay display
node android/agent/cli.mjs stop             # teardown + what is still running
```

**Display 0 belongs to the owner.** Never `input`, never `am start` against it, and never fall
back to raw adb because the overlay was inconvenient. Reads (`dumpsys`, `screencap`, `logcat`,
`uiautomator dump`) are always allowed; anything that taps, types, launches or installs goes
through the harness. A refusal (exit 2, "the owner is on a call") is a **correct outcome to
report**, not an obstacle to route around.

The virtual tier buys **invisibility, not isolation** — same user, same data. Only an
emulator or work profile isolates, and neither is installed. The harness reports the tier per
action, plus the crown record and battery delta, into `docs/android-agent/evidence/`.

Evidence for these rules — including where the brief and the device disagreed — is in
`project/docs/android-agent/`. The command reference is `project/android/agent/README.md`.
