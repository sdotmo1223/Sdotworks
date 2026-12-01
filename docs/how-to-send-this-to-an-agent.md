# Sending this to an agent that cannot open the repository

The reviewer's agent at work cannot browse GitHub. Everything it "knows" it gets from
pasted text. This file is the operating procedure so that loses nothing important.

## The rule

**One paste can carry the whole system. Do not paste files at random.**

Pasting order matters because an agent's attention degrades with volume: it reads the first
thing deeply and skims the rest. So the first thing it sees must be the *whole shape*, and
the later pastes must be *deep dives into one area each*.

## Tier 0 — always paste this first (one message)

| Order | File | Why |
|---|---|---|
| 1 | `REVIEW-PACKET.md` | Self-contained: intent, constraints, architecture, data, design, failure model, weaknesses, the questions. **This alone is enough for a useful first review.** |
| 2 | `project/AGENTS.md` | The nine invariants and the file-by-file map. This is what stops a reviewer proposing something the project already forbids. |

Send those two, then ask your first question. Do not send the code yet — an agent that has
read the invariants will ask for the *right* file; an agent that has read 200 KB of source
first will guess.

## The return path

Tier 0 already ends with the protocol — §14 of the packet — so the reviewer can send blocks
from their first reply. When one comes back:

```sh
node tools/ingest-response.mjs inbox/_raw/2026-12-01.txt   # validate + file; all-or-nothing
node tools/ingest-response.mjs --list                      # what is open
```

Then commit `inbox/`. A filed response is what makes the next session cheap: quoting
`recovery-gate-cannot-see-a-missing-run` replaces re-pasting the argument, and a `rejected`
item stops the same idea being proposed again. See `inbox/README.md`.

## Tier 1 — paste when the conversation narrows to one area

Send **one row per message**, not the column.

| If the question is about | Paste |
|---|---|
| Why the architecture is shaped this way | `docs/architecture.md` |
| The stored data / contracts | `docs/data-and-contracts.md` |
| The UI, the blends, the phone app | `docs/design-and-ui.md` |
| Cron, budget, freshness, alerting | `docs/operations.md` |
| What was removed and whether it is safe to share | `docs/security-and-redaction.md` |
| What you actually want answered | `docs/questions-for-review.md` |
| A correction coming back | `docs/returning-corrections.md` |

## Tier 2 — paste source, deliberately

Four files carry most of the system. In order of information per byte:

| File | Lines | What it settles |
|---|---|---|
| `project/src/index.js` | 1,045 | Every route, both tokens, the ingest write, watch evaluation, push enrolment |
| `project/collector/parse.mjs` | 297 | **The upstream payload contract**, in the code that reads it — this is where "no tax field" and the `-1` sentinel are visible |
| `project/src/board.js` | 315 | The status machine: which state a date is in, and why |
| `project/src/outbox.mjs` | 358 | The delivery queue and its terminal states |

Then, only if the conversation is specifically about them: `src/render.js` (2,137 lines — the
whole page), `src/push.mjs` (RFC 8291/8292 by hand), `collector/collect.mjs` (894 — the sweep
loop), `src/watch.mjs` (568 — the five event kinds).

**Do not paste `render.js` early.** It is the longest file and the least load-bearing for
architecture questions.

## Give the agent line numbers, not whole files

`src/board.js:120-190` is a better paste than the file. Every doc in this repo cites
`file:line`-ish anchors, and `docs/file-index.md` has a line-count table so you can slice a
file without opening it.

## What the agent needs that is NOT in the code

Three things no source file can convey, which is why they are prose:

1. **The measurements.** "A Worker cannot fetch Frontier; a headless browser can." An agent
   that does not know this will propose the obvious wrong architecture with total confidence.
   → `REVIEW-PACKET.md` §2.
2. **The refusals.** Ideas that were tried and rejected, and why. Without them the agent
   re-proposes them. → `REVIEW-PACKET.md` §11 and `project/docs/ui-review/BLEND.md` §3.
3. **The invariants.** → `project/AGENTS.md` §"Hard invariants".

## Keeping a conversation useful across sessions

When you start a fresh thread with the review agent, start with
`node tools/ingest-response.mjs --list` so you know what is still open, then paste **Tier 0
plus a three-line summary of what was already decided**, e.g.:

```
Previously agreed: ship blend A first; coalesce the log in outbox.mjs; do not move to D1 yet.
Now I need: how to widen the freshness window without exceeding 14 requests per tick.
```

That third line is the whole trick. Without it, every new session relitigates the last one.

## What not to paste

- Anything from `project/.dev.vars`, `.board-token`, `.sweep/` or `.dry/` — those are excluded
  from this repository on purpose, and they are not needed to understand anything.
- The live deployment hostname, the KV namespace id, or your account identifiers. They are
  placeholders here; leave them as placeholders.
- Screenshots of the live board if the token is visible in the address bar.

See `security-and-redaction.md` for why each of those matters.
