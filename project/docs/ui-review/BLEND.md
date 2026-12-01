# Review of the five proposed concepts, and three blends of ours

Source: `provide me code for each of these moving forward.....txt` (five full `renderPage`
implementations: *Flight Strip*, *Command Deck*, *Editorial Gazette*, *Glass & Monolith*,
*Tactical Pocket Radar*). Rendered drafts of the blends:
`docs/design-2026-11-12/blend-drafts.png` (from `docs/ui-review/blend-drafts.html`).

---

## 1. What they actually proposed

| Concept | Core idea | Worth taking |
|---|---|---|
| 1 Flight Strip | Split-flap ticket stubs, acid full-bleed best-move strip, one-line ticker masthead | The **one-line masthead** (ours spends ~250 px on identity) |
| 2 Command Deck | Dense tabular matrix, telemetry header | The **column discipline**; nothing else is new |
| 3 Editorial Gazette | Broadsheet: hairlines instead of boxes, one body size, calm rhythm | **The whole instinct** — it is the direct answer to "too many equal boxes" |
| 4 Glass & Monolith | Rounded cards, layered surfaces, accent glows | Nothing for this board: radius and glow fight the print-sleeve identity |
| 5 Tactical Pocket Radar | Fixed bottom thumb dock, horizontal date chips, coalesced log, "can I make it" | **All four ideas** — the strongest of the five |

Shared across all five: a **segmented view control** (Board / 7-Day Plan / Wishlist /
Updates), a **date filter**, a **7-day projection tab**, and a **localStorage wishlist**.

## 2. Verdict

**Take the interaction; do not take the code.** The interaction ideas are good and two of
them (date chips, coalesced log) are better than what we have. The implementations are
not drop-in: several would fail the gate, and two would break promises this project made
deliberately. Concretely, as pasted:

1. **`esc()` no longer escapes.** The mapping emits raw characters (`&`, `<`, `>`, `"`, `'`)
   instead of entities. If that is a paste artifact, fine — but as written it turns
   `err.detail`, `e.reason`, city names and destination strings into live HTML. `esc` is
   the only thing standing between a parsed payload and the document.
2. **`dropped` prints as "dropped".** `stText` maps only `pending` and echoes every other
   state raw, so an expired entry reads `dropped` where the page's vocabulary requires
   `expired`. The label assertion in `test/channel.mjs:113` pins the four words, but today's
   fixture carries no dropped entry, so that assertion would not catch this — the page would.
3. **`ALERT_KIND` is gone.** Entries print `opened`, `gone`, `departing` — machine words —
   instead of `seats opened`, `sold out`, `departing soon`.
4. **The interaction layer is missing.** No `openSheet`, no watch strip, no `unwatch`, no
   pin handler, no ICS/calendar export, no `navigator.serviceWorker.register`, no 60 s
   auto-reload. `test/watch.mjs` asserts the strip and its "Alerts: …" line, so the suite
   goes red; and without service-worker registration **push enrolment cannot work at all**.
5. **The push routes changed shape.** `/api/push/subscribe?token=…` and
   `/api/push/test` with no `Authorization` header. Our Worker takes the token from the
   path/header, and putting the board's only secret in a query string is exactly what
   commit `598b593` added a floor against (query strings land in logs and `Referer`).
6. **`#updates` becomes a hidden panel.** An anchor cannot unhide a `hidden` element, so
   the door we just built stops working, and browser back does not change tabs. Only
   `?focus=` survives, because `focusRow()` calls `showTab('board')`.
7. **The arrival no longer lights the cause.** `?focus=` scrolls to the row but never adds
   `.ev-active` to the log entry that fired it, so the page loses the "this is why you are
   here" cue.
8. **Empty dates print a machine state.** `Status: ${d.status}` puts `noflights` /
   `above` / `blocked` on screen and deletes the explicit reason copy — the invariant
   ("an empty grid is a forbidden state") is about words a human can act on.
9. **Rows lose their evidence.** No `checked ≤ N min`, no `lowest fare`, no carried-row
   disclosure, no `leave by · leave now` (except in theme 5), no permalink, no per-date age
   chip. Cleaner rows, but the honesty line is what the row is for.
10. **The wishlist is a second, weaker subscription.** localStorage, no alerts, just a
    count of matches. It looks like a watch and does nothing; a wish *is* a watch you have
    not armed. It also breaks "one implementation per behaviour".
11. **The 7-day planner promotes a projection to a tab.** It drops "a projection is a
    pattern, not a ticket", prints raw confidence (`repeated (2x)`) instead of the ink
    scale, and projects every route in the ledger rather than the watched ones — so it
    claims routes nobody asked about.

Also worth saying: the document's test instruction (`node test/updates.mjs && node
test/channel.mjs`) would not have caught any of this, because `npm test` also runs
`watch`, `shapes`, `outbox`, `push`, `stress` and `doc-lint`, and the failures above land
in the first two.

## 3. What I kept out on principle

- **Tabs that hide the board.** The board is the product; a tab bar over it puts the fare
  behind a tap and adds a second navigation state. Doors as **anchors** give the same
  affordance without either cost.
- **A 7-day tab.** Projections are a study. Ours is a folded row with its caveat inside;
  that is the right weight for it until the ledger can prove a pattern at scale.
- **A wishlist.** If a destination deserves storage, it deserves a watch (KV, delivery,
  the log). A localStorage list is a promise the app cannot keep.
- **Radius, glow, frosted glass, serif.** The identity is matte stock and hard rules.
  Editorial calm (concept 3) can be had with hairlines and rhythm, without changing type.

## 4. The three blends

All three keep: one document, `?focus=` arrival, the best-move answer above the fold, the
per-row evidence, every empty/failure state, one enrol button, and no external requests.
All three take the **date chips** and the **coalesced log**. They differ in the first
screen and in how much chrome survives.

Measured from the rendered sheet at 412 px (`blend-drafts.png`):

| Draft | First row at | Frame height | Takes from them | Keeps from ours |
|---|---|---|---|---|
| **A · Deck** | ~528 px | ~860 px | segmented control as the spine, date chips, coalesced log | masthead, cards, doors, deaf banner, ruling line |
| **B · Thumb** | ~333 px | ~606 px | bottom dock, one-line masthead, borderless best move, chips | row anatomy, evidence line, log ink, notes |
| **C · Ledger** | ~428 px | ~788 px | hairlines instead of boxes, one body size, ledger log | type system, prices, badges, every state |

**A · Deck — the cheapest real improvement.** The masthead stays; the doors become a
three-cell bar with counts (`Board · 38`, `Log · 4`, `Notes`); the best-move card stays a
card; date chips sit under it and filter in one tap. Cost: markup + CSS in `render.js`,
one new client handler for chips (the text filter already exists), no test changes except
the ones that count doors/anchors. This is the draft I would ship first.

**B · Thumb — the phone answer.** 333 px to the first fare, because the masthead collapses
to one line (`RDU GOWILD · 14 routes · updated 6m`) and the best move loses its box. The
fixed dock means the board, log and notes are always one thumb away, and the notes can be
long again without burying the board. Costs: `padding-bottom` on the page, `scroll-margin`
on rows so an anchored row is not hidden by the dock, and the sheet must sit above the
dock (z-order). The identity loses some of its poster quality — that is the trade.

**C · Ledger — the answer to "too many equal boxes".** No card fills, no 1 px box around
every surface: a top rule, a big price, hairlines between rows, and the log as a two-column
ledger (entry left, state right). The type system is unchanged (display / sans / mono, no
Georgia). It is the calmest of the three and the most work: every surface restyled, and the
contrast of `--faint` on hairlines needs checking at 412 px in daylight.

## 5. The one change that is not CSS: coalescing the log

Their best idea, and it is a data change. Today `outboxStatus()` returns every entry, so
64 rows arrive for essentially two routes. The shape I would add (server side, in
`src/outbox.mjs`, so the page cannot invent it):

```
{ dest, kind, n, firstAt, lastAt, state, reasons: [] }   // one line per dest+kind+state
```

Rules: group within the retained window; `n` counts the repeats; the line reads
`DTW · seats opened · 4× today · last 15:02 · delivered · shown`; a group containing a
failure keeps the worst state and lists its reason; tapping expands the trail (the
individual entries stay in the DOM, so `test/channel.mjs`'s state-label assertions still
see every state). The page budget then stops growing with repeats, which is the only way
"64 updates today" stops reading as 64 different things.

## 6. Recommendation

1. **Ship A** — it is a day's work, keeps every gate, and moves the first fare up.
2. **Then B** — the dock is the right ergonomics for the one device this is read on.
3. **Hold C** for a full visual pass, when there is appetite to restyle every surface
   rather than add a surface.
4. **Do the coalescing in `outbox.mjs` first**, whichever draft wins: it improves all
   three and it is the only item here that changes what the page says, not how it looks.
