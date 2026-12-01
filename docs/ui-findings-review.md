# The UI review, checked against `render.js`

*2026-12-01. An independent audit (a second agent, no access to the first one's reasoning) plus a
line-by-line read of `project/src/render.js`. Ten factual claims, one false, one miscategorised
set, and one proposal that reverses a decision already filed.*

The review is right about more than it is wrong about: the tap targets, the contrast floor, the
dead CSS, the reload interruption and `focusRow` are all real, and they are the kind of thing a
code read finds and a test suite does not. The problem is the framing — "4 hard invariant
violations" — and the copy it proposes for the receipt.

---

## 1. Claim by claim

| # | Claim | Verdict | Evidence |
|---|---|---|---|
| 1 | `seats === 0` renders `sold out`; `ALERT_KIND.soldout` is `sold out` | **True** | `render.js:530`, `:225` |
| 2 | `STATE_TEXT.sent` is `delivered`, and *Older updates* prints a bare `delivered` with no ack check | **Partly** — first half true, second half false | `:275`; the archive at `:385` calls `stateTextFor(g.state, g.acked)`, which always appends `· shown` or `· unconfirmed` (`:323–324`). There is no bare `delivered` anywhere |
| 3 | Leave-by renders `leave by HH:MM` | **True** | `:544`, including `· leave now` |
| 4 | Price interpolation has no NaN / `≤ 0.01` guard | **True in the renderer** | `:553` — `toFixed` on a non-finite value prints `NaN`. `board.js` filters upstream, so this is defence in depth rather than a live bug |
| 5 | `.kicker .live` has a box-shadow; `.sheet` has `0 -18px 40px` | **True** | `:1083–1084`, `:1462–1464` |
| 6 | `focusRow` selects all `li.row` (including the Best Move hero), never clears a prior focus, and concatenates classes | **True** | `:1878` selects all; the hero is `<ul class="rows drows">` rendered at `:1519` before `#rows` at `:1526`; `:1882` is `className += ' is-focus'` with no removal in `:1876–1888` |
| 7 | The 60-second reload ignores `#q` and open `<details>` | **True** | `:1994` checks only `document.hidden` and `#wsheet` |
| 8 | `.ev.ev-active` declared twice; `.ev .est` unused | **True** | `:1370` and `:1373`; `.est` styled at `:1363`, `:1374`, never emitted |
| 9 | `.act` tap targets ~12 px tall | **True from CSS** | `:1161–1163` — `padding:0 0 2px`, `font-size:8px`, no `min-height` |
| 10 | `--faint: #5d5950` used at 7.5–8 px | **True** | `:1062`; sizes at `:1214`, `:1183`, `:1203` |

The information-architecture claim also holds structurally: `bestDeal` (`:1519`) → `updatesSection`
(`:1520`) → `watchBar` (`:1522`) → `#rows` (`:1526`). The log does sit above the board.

**Not verified:** the "~850–1,050 px to the first fare" figure. That needs a rendered 412 px
viewport, and no browser was opened for this review. The section order is verified; the pixel
count is not.

## 2. The false claim matters, because it is the one the fix rests on

The review says the archive loop prints `delivered` with no ack check, and uses that to justify
replacing the vocabulary with `accepted (201)`. The archive loop passes `g.acked` through the same
formatter as the active list. The premise is wrong, so the conclusion loses its support.

## 3. The proposal that reverses a filed decision

Round three decided this explicitly (`inbox/2026-12-01-r2-ack-device-level-only-delete-shown-branch.md`):

> delete the `shown` branch **and keep the qualifier constant — `delivered · unconfirmed`**,
> because a bare "delivered" is the 201-means-accepted overclaim §6.3 forbids.

The UI review proposes `STATE_TEXT.sent = 'accepted (201)'` **and** keeps a `shown` branch. That is
two reversals: a new word for the state, and a per-event confirmation the code cannot support (the
receipt carries no event key). It may be a better idea than the decision — but it is a reopening,
and it should be argued as one, not slipped in under "invariant violation".

## 4. "Four hard invariant violations" is the wrong frame

`project/AGENTS.md` numbers nine invariants. Only the price guard touches one (I3: never
`$0.01`, `$NaN`, `undefined`). Zero-seat wording and the static buffer are **honesty** problems —
real, already accepted, already in §16.8 — but nothing in `AGENTS.md` covers glow, tap targets or
contrast. Calling all four invariant violations makes the two cosmetic items look non-negotiable
and the two copy items look like bugs rather than decisions.

The honest split:

- **Bugs:** `focusRow` targeting, the reload interruption, the price guard, dead CSS.
- **Decided copy work:** `0 GoWild left`, the buffer label, the ack qualifier.
- **Accessibility debt:** tap targets, `--faint`, the two box-shadows (the project's own design
  rule says no glow, so removing them is consistent, not a new policy).

## 5. What I would accept from this review, in order

1. **`focusRow`** — the one genuine functional bug, and the fix sketched is close to right. Two
   corrections: scope to `#rows li.row` (as proposed), and use `classList.add` rather than
   `className +=` so a repeated tap cannot accumulate the class. Clearing `#q` is a judgement
   call; a focused row should probably *not* silently drop the user's filter, but it must not
   scroll to a row the filter has hidden.
2. **Price guard** — cheap, and I3 is a numbered rule. A `money()` helper would also remove eight
   repeats of `MAX_ALL_IN.toFixed(2)`.
3. **Tap targets and `--faint`** — the numbers are checkable and the current values are too small
   and too dim. The exact floors (32 px, 4.3:1, 9.5–10 px) are proposals, not measurements; the
   S23 is the only place to confirm them.
4. **Reload pause** — pause when `#q` has a value or any `details[open]` exists. Low risk.
5. **Dead CSS** — delete `.est`, merge the duplicate `.ev-active` blocks.
6. **IA move (`#updates` below `#rows`)** — this is B · Thumb's own decision (round two), so it
   belongs with that layout work, not with the copy fixes. Moving it now would ship half of B ·
   Thumb without the dock that makes it navigable.

## 6. Questions back to the UI reviewer

1. **`accepted (201)`** — do you mean to replace the state word or the qualifier? Round three
   chose the qualifier because a 201 is acceptance, not display; if you want to reopen that, say
   what the log gains. It currently cannot prove display per event either way.
2. **The contrast figure** — was 2.7:1 computed or estimated? If computed, state the pairs; if
   estimated, the S23 in daylight is the measurement.
3. **The fold number** — "~850–1,050 px" needs a viewport. Do you have a rendered measurement, or
   is it a sum of section heights? The order is verified; the total is not.
4. **`focusRow` and `#q`** — should arriving from a notification clear an active filter, or
   should the filter win and the row stay hidden? The current code does neither consistently.

## 7. What this review did not see

It read `render.js` alone. Three relevant facts live outside it: the round-three ack decision, the
`0 GoWild left` decision (already accepted), and the B · Thumb banner-stack decision. A UI review
that only sees the file will keep re-proposing decisions that are already made — which is the
argument for sending `docs/round-3-summary.md` alongside the code, not the code alone.
