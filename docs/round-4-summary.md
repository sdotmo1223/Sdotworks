# Round four — the next improvements, ranked

*2026-12-01. No new blocks this round. After three rounds the loop works; what it does not have
is a way to improve itself, and the board has six decisions waiting and a few gaps the review has
not touched yet. This is the proposal list: what I would build next, in order, and why.*

State: `inbox/` holds 19 items — 6 `done`, 11 `accepted`, 1 `rejected`, 1 `open` (`q8`). The
work list is §16.8 items 1, 4, 8, 9, 10, 11. Nothing below is committed as code.

---

## 1. The review loop

Ranked by value per hour, with the evidence from the last three rounds.

### 1.1 Generate the round digest from `inbox/` — `tools/review-digest.mjs`

**What.** A script that reads every filed item, its status and its `## Resolution`, and writes
`docs/round-N.md`: counts, decisions, open items, and the `ASKS` nobody has answered. The round
summaries I have been writing by hand become generated documents with a hand-written preamble.

**Why now.** Three rounds in, the summary is the only part of the loop still done from memory.
Round three's first draft said "10 done, 7 accepted" when the files said 6 and 11 — I caught it by
running `--list`, not by writing carefully. A generated digest cannot drift from the inbox, and it
makes the loop cost one command per round instead of an hour of prose.

**Cost.** ~80 lines, no dependencies, read-only. The prose that matters (what changed, what the
code says) still needs a human; the inventory, counts and unanswered asks do not.

**Risk.** Low. Worst case it produces a boring document that is still correct.

### 1.2 Split the stable brief from the round log

**What.** `REVIEW-PACKET.md` is now ~1,200 lines. §16, §17 and the round appendices are roughly a
third of it. Extract a `REVIEW-BRIEF.md` containing §0–§13 (the system as it is) and leave the
rounds as appendices that link back. A reviewer with a context cap reads the brief; one with room
reads everything.

**Why now.** Every round adds 150–200 lines to a file a reviewer is expected to read cold. The
brief is the part that does not change; the rounds are a log. Mixing them means a new reviewer
pays for three rounds of history before reaching the architecture.

**Cost.** Mechanical move plus link repair. One hour, and the §0 table becomes the router.

**Risk.** Section numbers are referenced from `inbox/` resolutions and from the round docs. Either
keep the numbering and move the text (a brief that starts at §0 and stops at §13 still numbers
correctly), or renumber once and fix ~20 references. Keeping the numbers is cheaper and keeps the
old links honest.

### 1.3 `--open-asks`

**What.** `node tools/ingest-response.mjs --open-asks` lists every `ASKS` field on an item whose
status is not `done`, so the owner can answer a round's questions in one pass instead of
re-reading the files.

**Why now.** This round had four ASKs and every one had a concrete answer in the code; answering
them was the most valuable part of the transaction, and the only reason it happened is that I
read all six blocks. A listing makes that the default.

**Cost.** ~20 lines. **Risk.** none.

### 1.4 A `SUPERSEDES` field

**What.** An optional field naming an earlier id that this block replaces. The tool then marks
the earlier item `superseded` (a fifth status) and links the two.

**Why now.** `q7` is the case: the reviewer first proposed regrouping the log by `dest+kind+date`,
then in round two argued for keeping `state` in the key. I inferred the withdrawal and wrote it
into the resolution; nothing in the format required it. Inference works until it doesn't.

**Cost.** Parser + validator + template + one line in §14. ~2 hours with tests.

**Risk.** Low, but it is a schema change: old files stay valid because the field is optional.

### 1.5 A `PATCH` field, checked but not applied

**What.** An optional field holding a unified diff. `--dry-run` runs `git apply --check` against
`project/` and reports whether it would apply; filing stores the diff as text and never touches
the tree.

**Why now.** Half the accepted items are five-line changes (the sort comparator, the `isDegraded`
grace window). A diff is unambiguous where prose is not, and `--check` catches the case where the
reviewer's copy is stale — which is the failure mode this loop is most exposed to.

**Cost.** ~60 lines plus validation. **Risk.** Medium: a diff field invites the reviewer to write
code against a snapshot; `--check` has to fail loudly, and the resolution must still be the
owner's.

---

## 2. The board

Ranked by value under the existing constraints — $0 recurring, one reader, polite to Frontier,
read-only.

### 2.1 Finish the six decided items first

§16.8 items 1, 4, 8, 9, 10, 11 are decided, small, and already argued. Shipping them is worth more
than any new idea because each removes a place where the page can lie or the loop can stall:
the ack qualifier, the token-removal ordering, the dispatch grace window, the severity sort, the
banner stack, and the `gone` cause.

### 2.2 Clock events from `scheduled()` — the alert that does not depend on collection

**What.** Evaluate `soon` and `left` from the stored snapshot on the Worker's 15-minute cron,
without a sweep. Both are functions of the clock and the departure time; neither needs a fresh
fare.

**Why.** Today every watch event is planned inside `/api/ingest`, so a collector stall freezes the
bells entirely — the exact state the board is built to survive. Measured gaps are ~60 minutes, and
a stalled collector can go hours. An alert that says "your flight leaves in three hours" is true
even when the last fare is two hours old, as long as the copy says which fact is stale.

**Cost.** A clock-only planner in `watch.mjs` (skip fare comparisons when `obs.stale`), one call in
`scheduled()`, dedupe already handled by `announced` keys. Zero Frontier requests.

**Risk.** Double-firing with the ingest path, and a "soon" about a fare that has since sold out.
The first is solved by the existing announce key; the second needs the copy to distinguish "this
departure leaves in 3h" from "this fare is still bookable".

### 2.3 Wire the Android app to `/api/board`

**What.** The native app has no network permission and renders a bundled fixture marked `SAMPLE`.
One permission and one fetch makes the second surface live.

**Why.** It is the largest honest gap between what exists and what is claimed: two skins, a real
capture, and no live data. It is also the only surface that works when the PWA's service worker
does not.

**Cost.** One manifest permission, one fetch, one cache, offline fallback. Token handling is the
only real decision: the app is single-user, so storing the board token in app prefs is defensible
— or add a token-free JSON mirror of `/rdu`.

### 2.4 The survival backtest (`q9`)

**What.** A standalone script over one snapshot: median survival per (dest, weekday), typical
first-seen hour, hit rate against the last two weeks.

**Why.** It is the only proposed idea that answers a question the board cannot: wait or book. The
inputs exist (`firstSeen`, `fares`, `history`), `timing.mjs` already prints release windows with
`MIN_SAMPLES = 10`, and it costs nothing to delete if variance is too high.

**Cost.** ~40–60 lines, no new keys. **Risk.** Survivorship: `firstSeen` only sees what was
observed inside a two-date window, so "survival" is censored by the sweep cadence — the same
censoring `timing.mjs` already documents. The first version must print its denominator.

### 2.5 Reconcile I4 and measure the 28-request burst

**What.** `project/AGENTS.md` says 14 requests per tick; `sweep.yml` sets 28. Pick one and make the
other agree, then read `state.refusalDays` over a week.

**Why.** The invariant is the politeness contract, and it currently contradicts the code. The
rollback rule is already written (one number); the missing part is the measurement that says
whether 28 is safe to keep. This is the cheapest item on the list and the one that protects the
project's only external dependency.

### 2.6 What I would not do

- **A second origin.** Documented as a trap: it halves RDU's effective freshness.
- **Parallel fetches or retries.** The refusal zone is measured; politeness is the invariant.
- **A third scheduler.** The third failure domain is the argument against it.
- **D1.** Rejected at one user, and the per-event-key change removes the pressure.

---

## 3. Suggested order

1. §16.8 items 9 and 1 (sort, ack qualifier) — hours, visible, decided.
2. 2.2 clock events — the only structural gap left in the alert path.
3. 1.1 digest generator — makes the next round cheaper than this one.
4. §16.8 items 8 and 4 (dispatch grace, token ordering) — both need migrations, do them together.
5. 2.4 survival backtest — a report, deletable, no risk to the board.
6. 2.3 Android wiring — the biggest user-facing change, last because it needs the phone.

---

## 4. Questions back

1. **Clock events (2.2).** Is a `soon` alert honest when the fare behind it is older than the
   freshness ceiling? My reading is yes if the copy says "this departure leaves at 18:40; the fare
   was last checked at 15:02" — but you have been stricter about this than I have.
2. **Digest (1.1).** What would you need in a generated digest to resume a session cold — ids and
   statuses only, or the resolutions in full?
3. **Brief split (1.2).** Does your context budget actually care, or is a 1,200-line packet cheap
   for you to read? If it is cheap, the split is not worth the link churn.
4. **Android (2.3).** Token in app prefs, or a token-free JSON mirror of the public board? The
   second is cleaner to reason about and exposes exactly what `/rdu` already exposes.
5. **Order.** Would you move the survival backtest ahead of the clock events? Your argument for
   acting-now-vs-waiting was the strongest idea in round one, and it ships without touching the
   alert path.

## 5. Help needed

- **`state.refusalDays`** from the live board after a week at 28 requests. It decides whether I4
  becomes 28 or the budget goes back to 14.
- **A `soon`-during-stall observation**, if you have ever seen one: a watch whose flight left with
  no alert because collection was down. That is the evidence for 2.2.
- **Nothing else blocks.** The six decided items are all local.
