# Where the code is

*The reviewer asked for the UI code and the project code. Both are already in this repository —
`project/` is the verbatim tree, not excerpts. This page is the index, so a request for "the
code" becomes one file path instead of a search.*

`project/` holds **193 files** — source, tests, workflows, docs and the Android app — with two
substitutions only: the KV namespace id is a placeholder and there is no `.dev.vars`. No token,
cookie, key or live hostname appears in it. `SECURITY.md` has the exact list.

---

## 1. The short answer

| Asked for | Path | Lines |
|---|---|---|
| **The UI** | `project/src/render.js` | 2,158 |
| The status machine behind the UI | `project/src/board.js` | 315 |
| The design intent, surface by surface | `project/docs/ui-review/BRIEF.md` | 409 |
| The five-concept comparison and the blends | `project/docs/ui-review/BLEND.md` | 143 |
| The Android skins (FLAP / GRID) | `project/android/app/src/main/java/com/freebuff/gowild/` | 827 (12 files) |
| **The Worker** (routes, tokens, cron) | `project/src/index.js` | 1,045 |
| The collector | `project/collector/collect.mjs` | 894 |
| Upstream → row normalization | `project/collector/parse.mjs` | 297 |
| CI (crons, recovery gate, budget) | `project/.github/workflows/sweep.yml` | 216 |
| The nine invariants and the file map | `project/AGENTS.md` | 341 |
| Tests | `project/test/` | 6,374 (30 modules, entry `test/all.mjs`) |

`REVIEW-PACKET.md` §17 carries six excerpts with their comments, if a whole file is too much for
the channel.

## 2. Two documents that are already "the code", and their date

`project/docs/ui-review/` contains two pre-built code packets, made for the earlier design
review:

| File | Contents | Lines |
|---|---|---|
| `UI-CODE.md` | the whole interface, verbatim between fences | 2,014 |
| `DATA-CODE.md` | the data/Worker modules, verbatim between fences | 3,191 |

**Both are pinned**: their headers say *"commit 2938f73 plus the uncommitted U-F density pass
(2026-11-13)"*. The UI has moved since — the copy inside `UI-CODE.md` is 1,997 lines and the
file is 2,158, and on 2026-12-01 the tree gained two fixes (`focusRow` scoped to `#rows` with one
focus at a time, and a fare guard that prints `fare n/a` instead of `$NaN`) — so the snapshot
predates those too:

- for **current behaviour**, send `project/src/render.js`;
- for the **design argument** and the numbered surfaces the brief refers to, `UI-CODE.md` is
  still the right document, as long as it is read as a snapshot rather than as the tree.

This map exists because that distinction was not written down anywhere else.

## 3. What to send, by question

**A. The open items** (~4,800 lines; the smallest useful set)

```
project/AGENTS.md
project/src/render.js
project/src/board.js
project/src/outbox.mjs
project/src/index.js
project/collector/parse.mjs
project/.github/workflows/sweep.yml
```

That is the invariants, the page, the status machine, the delivery state machine, the router and
token gates, the parser, and the workflow — every file named in §16.8 and in the round-two
questions.

**B. UI only** (~3,600 lines)

```
project/docs/ui-review/BRIEF.md      # what each surface is for
project/src/render.js                # the current page
project/src/board.js                 # the states it renders
project/android/app/src/main/java/…  # the two native skins, 827 lines
```

**C. Everything**

`project/` as a directory (or the repository itself). 38,795 lines of text across 193 files,
including `project/tools/` — 24 diagnostic scripts (probes, screenshot diffs, fixture builders,
`recovery-gate.mjs`) that are not part of the running system.

## 4. If the channel truncates

`render.js` is the largest single file at 2,137 lines. Send it alone first — it is the UI, and
everything else is supporting. Then `board.js` (315) and `outbox.mjs` (358) fit in one paste
each. `index.js` is 1,045 and is the only other file likely to hit a limit.

## 5. What is *not* in here, and why

- `node_modules/`, `.wrangler/`, `state.json` — build and runtime output, git-ignored.
- `.dev.vars` — held a Frontier session cookie; never committed, absent at every commit.
- Real KV namespace id, Worker hostname, board token — replaced with placeholders.
- Captures and screenshots beyond the three PNGs in `project/` (the board and the watch sheet,
  both from a real sweep).

`SECURITY.md` is the authoritative list; `docs/security-and-redaction.md` records each
substitution.

## 6. Keeping this current

If a file in `project/` changes, the line counts above and the pin dates on `UI-CODE.md` /
`DATA-CODE.md` are the first things to go stale. They are deliberately written down rather than
computed, so a wrong number is visible; `tools/build-file-index.py` regenerates the inventory in
`docs/file-index.md`.
