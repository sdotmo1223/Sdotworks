# Questions for review

The owner's ask, stated once and cleanly. Each item says what a good answer looks like, so
a reviewer can tell a satisfying answer from a plausible one.

`REVIEW-PACKET.md` §13 is the same list with full context. This file is the short form —
the one to paste when you want an agent to *get to work* rather than read.

---

## 1. Architecture — is the shape right?

**Constraint:** collection must run a real browser (bot protection fingerprints the client);
serving must be free; the whole thing must stay at $0; the schedule must not be silently
droppable.

**What we do now:** GitHub Actions cron runs Playwright → POSTs a snapshot to a Worker →
Worker serves from KV. A Cloudflare Cron Trigger on the Worker calls GitHub's
`workflow_dispatch` when the board is >40 min stale, because GitHub drops schedule events.

**A good answer:** names a concrete alternative and says what it costs in failure modes —
specifically, what happens when the thing you move the trigger to is the thing that is down.
Bonus points for pointing out that collection and serving being separate machines is *also*
what makes the board survive a collector outage.

## 2. Honesty — is anything overstated?

The board claims: *"estimated all-in"* (never a verified total), *"carried from HH:MM"*
(never a fresh price), *"no data yet — not 'no flights'"*, *"left"* (never *"sold out"*), and
on the phone *"SAMPLE"* (a bundled snapshot is not a live board).

**A good answer:** names a place where the interface implies knowledge the data cannot
support, and either fixes the claim or the data. The known-and-labelled ones do not count.

## 3. Data — one KV document

The board (`state`) is a single JSON document with one writer. The **watch record**
(`w:rdu:<DEST>`) has two: the phone's edit and the ingest path's evaluation. Is D1 — free
tier, 100k writes/day — clearly better *now*, or is splitting the watch record enough at one
user? (The packet's earlier claim that the board raced a watch write was wrong; see
`REVIEW-PACKET.md` §16.3.)

**A good answer:** either shows the race is actually benign (with a reason), or shows a
free-tier option that is clearly better *without* adding a new failure mode to a system whose
whole value is that it cannot fail silently.

## 4. Design — which blend ships?

Three measured directions exist (`project/docs/ui-review/BLEND.md` §4):

| Blend | First fare at | Frame height | Cost |
|---|---|---|---|
| **A · Deck** | ~528 px | ~860 px | a day — markup + CSS, one client handler |
| **B · Thumb** | ~333 px | ~606 px | dock padding, `scroll-margin`, z-order |
| **C · Ledger** | ~428 px | ~788 px | every surface restyled |

The device is a 412 px phone. The board is the product; a tab bar over it is rejected because
it puts the fare behind a tap.

**A good answer:** picks one, says why for *this* user (a traveller checking at the gate), and
names what it gives up.

## 5. The next 10× idea

Constraints are hard: **$0 recurring, one user, read-only, polite to Frontier**.

Considered and not built: multi-origin revival; a "can I make it" leave-by estimator that uses
real drive times and TSA waits (the board ships a fixed departure − 120 min instead); a shared
read-only board for a friend; fare-survival prediction from the `fares` ledger; a
route-discovery probe for city pairs not currently served.

**A good answer:** one idea, the constraint it respects, and the smallest version that would
prove it is worth building. An idea that needs a card is not an answer.

## 6. Corrections

Anything in this packet that is wrong, overstated, or missing. The owner would rather be
corrected than agreed with. Format: `returning-corrections.md` — or, to have it filed rather
than just read, the block in `REVIEW-PACKET.md` §14.

---

## How to fail this review

- Proposing a stack migration without saying what it buys under *these* constraints.
- "Add monitoring/observability" as a headline — the board's entire design is a visibility
  system; say which state it still cannot see.
- Solving freshness by asking for more requests per tick. Politeness is not negotiable, and
  the burst has a measured refusal zone.
- A recommendation that requires a paid tier, a card, or a second always-on machine without
  saying plainly that it breaks the $0 constraint.
