# inbox/ — the return channel

The reviewer uses a stronger model, but only at work: no repository access, no way to reach
this project between sessions, and no memory of the last conversation. Whatever they write in
the chat window dies with the window.

This folder is how it survives. The reviewer emits **structured blocks**, the owner pastes a
reply into one file and runs one command, and each block becomes a committed file with an id,
an index row, and a status. Months later — in a different session, with a different model —
`inbox/` is still readable, and the reasoning is still there in their words rather than in a
paraphrase.

The owner is the courier. **The repository is the middleman.**

```
reviewer (work model)                 owner (a courier, twice)              repo
─────────────────────                 ───────────────────────              ────
emits blocks in the reply  ──paste──▶ inbox/_raw/<date>.txt  ──ingest──▶  inbox/<date>-<id>.md
                                                                          inbox/INDEX.md
       ▲                                                                        │
       └───────────── next paste quotes the id, not the whole idea ◀────────────┘
```

## The loop

1. **Send** `REVIEW-PACKET.md` (its §14 is the protocol) and `project/AGENTS.md`.
2. **Receive** a reply containing one or more blocks like `inbox/TEMPLATE.md`.
3. **Save** the whole reply as `inbox/_raw/2026-12-01.txt`. That folder is git-ignored, so a
   stray secret in an unfiled paste can never be committed.
4. **File it:**

   ```sh
   node tools/ingest-response.mjs inbox/_raw/2026-12-01.txt
   ```

   Validation is all-or-nothing. If any block is malformed, nothing is written and every
   problem is listed with a line number.
5. **Commit** `inbox/`. The suggestion is now part of the project, with a stable id.
6. **Resolve** it: change `status: open` to `accepted`, `rejected` or `done` in the front
   matter, write what actually happened under `## Resolution`, and run:

   ```sh
   node tools/ingest-response.mjs --reindex
   ```

Rejected items stay. A recorded rejection is what stops the same idea being proposed again in
six weeks, and it is the only part of this channel that saves more time than it costs.

## What lives here

| File | What it is |
|---|---|
| `TEMPLATE.md` | The block to copy. This is what the reviewer fills in. |
| `INDEX.md` | Every filed response, one row each. Generated; do not edit by hand. |
| `YYYY-MM-DD-<id>.md` | One filed response: front matter (id, kind, area, severity, status), then the fields in the reviewer's words, then `## Resolution`. |
| `_raw/` | Pastes in transit. Git-ignored. Nothing here is authoritative. |

## Reading `inbox/` in a later session

```sh
node tools/ingest-response.mjs --list     # what is open, in filing order
```

Then open the file. The front matter is greppable:

```sh
grep -l '^status: open' inbox/*.md
grep -l '^area: collection' inbox/*.md
grep -l 'invariants: .*I7' inbox/*.md
```

## Rules for the reviewer

- **One block per idea.** A block that argues three things cannot be accepted or rejected
  cleanly, and its `status` then means nothing.
- **Ids are stable.** `freshness-window-40min-gate`, not `idea-3`. Quote the id when following
  up so the thread is traceable without re-pasting the argument.
- **`BREAKS` must name an invariant or say `none`.** Naming it is what makes an exception a
  decision instead of an accident. The nine are in `project/AGENTS.md`.
- **`UNKNOWNS` is the most valuable field.** It is the only record of where the reviewer's
  confident-sounding answer actually stopped being verified.
- **Never paste a secret, a cookie, a token or the live hostname into a block.** `inbox/` is
  public. The tool rejects JWT-shaped and cookie-shaped strings and warns on long hex and
  `*.workers.dev` hostnames; it cannot catch everything.

## Rules for the owner

- Do not edit the reviewer's text. Append under `## Resolution`; the disagreement is data.
- Do not delete a filed response because it was wrong. Set `status: rejected` and say why.
- Do not re-file a duplicate id. The tool refuses it on purpose.
