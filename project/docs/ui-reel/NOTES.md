# Eleven structures, one dataset

`/reel` on the Worker is the switcher; `/reel/v<1..11>` is one page. Every variant reads
the same `reelData()`: live fares from the snapshot, observed route-day slots from
`ledger.mjs`, release medians from `timing.mjs`, alert receipts from the outbox. Nothing
is mocked, so a page cannot look better than the data it would ship with.

## What they bring that is worth keeping

| Their idea | Why it survives |
|---|---|
| The week as a fixed rail (1) | The board answers "next 48 h". A week rail is the cheapest way to say *when* a better day is, without a tab and without hiding today. |
| The pair as the unit (2) | A GoWild fare is one-way; the owner's actual question is a round trip. Two legs side by side is the only structure here that states the real shape of the decision. |
| 14 × 7 at once (3) | One screen, no scroll, every route comparable. This is the fastest *pattern* read of the six, at the cost of type size. |
| Band × day shading (4) | Time of day is our least documented variable (see AGENTS: the hour table is the only evidence we will have), so a band grid is the right question to ask. |
| Ordered from now (5) | "When do I look" is a different question from "what do I book", and the spine is the only option that answers it. |
| One curve for the week (6) | Makes the week's *shape* the object rather than any single fare. |

## What must not be integrated

- **The 0–100 score.** It appears in five of the six and nowhere is its formula, its
  floor, or its denominator shown. A number with no receipt is the same defect as a
  price presented as verified — the invariant this project was built around. Every
  place a draft printed `88`, the reel prints what would have produced it: `seen 4
  times`, `2 slots`, or `—`. Cells keep their visual weight (bright where evidence is
  strong); the ink is a count.
- **A projected fare.** None of the drafts may print a fare on a day the collector did
  not ask about, and none of ours does. Days 3–7 carry departure times only.
- **A pair *score*.** The weaker leg is a real, explainable verdict ("out is a live
  fare, back is a schedule observation"); a single number for it is not.
- **The 7-day view as a *tab*.** Tabs hide the board behind a tap, and a push that
  names a departure has to land on its row. In the reel the week is a rail *inside* the
  page, or a shelf that leaves the board mounted.
- **Their per-option styling** (radii, glass, bespoke palettes). Eleven structures
  should be judged on structure, so all eleven use the project's ink. Colour is spent
  only on status: acid for live, amber for retrying, red for dead.
- **A dash that is omitted.** `—` is drawn, always, because an empty cell reads as
  zero. `BOS` and `CUN` in the ledger have no observation and say so in every cell.

## What ours already had that theirs lack

The alert log and its receipts (`delivered · shown`, `retrying`, `dead`), the channel
line, the freshness/coverage claim, the estimated-all-in label, and the coalescing of
repeated alerts. Draft A's doors and date chips survive into two of the five blends
because they were the only controls that measured well on the phone.

## The five blends

| # | Name | Structure | Takes from |
|---|---|---|---|
| 7 | Deck, extended | doors + week rail + chips + coalesced log | Draft A + their week |
| 8 | Shelf | board whole; week / pair / log in a sticky shelf | their pair bar, flipped into a pane |
| 9 | Grid with receipts | their matrix, every cell opens its evidence | their 3, made checkable |
| 10 | One clock | departures and alert receipts on one time axis | their 5, with our log inside it |
| 11 | Two clocks | ahead on the left, happened on the right, pair below | their 2 + our log |

## Cold start, which is the first week of real use

`ledger.mjs` needs observations; `timing.mjs` needs ten timed sightings per route before
it may name an hour. On a fresh state the honest page is mostly dashes, and each of the
eleven has to survive that: the heatmap draws empty cells, the ledger draws `—`, the
timeline prints "no route has enough timed sightings to name a release hour yet", the
study curve sits on the axis. A dash that is drawn is information; a dash that is
omitted is a lie about zero.
