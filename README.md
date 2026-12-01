# Sdotworks

A public working copy of one personal project — **GoWild RDU Board** — packaged so that an
agent or engineer who cannot browse this repository can still understand it completely from
pasted text.

Three folders, one rule each:

| Folder | What it is |
|---|---|
| `REVIEW-PACKET.md` and `docs/` | The reading layer. Intent, architecture, data contracts, design, operations, security posture, and the specific questions the owner wants answered. Written to be understood without the code. |
| `project/` | The real project, copied verbatim from the working tree, with secrets and account identifiers removed. Nothing here was rewritten for presentation. |
| `inbox/` | The return channel. The reviewer's replies, filed as committed records with stable ids and a status each — so an answer given at work still exists in a later session. |

Start with **[`REVIEW-PACKET.md`](REVIEW-PACKET.md)**. It is self-contained: one paste is
enough to give a reviewer the whole system.

If you are the reviewer: **[`docs/questions-for-review.md`](docs/questions-for-review.md)**
is what the owner actually wants back, and
**[`docs/returning-corrections.md`](docs/returning-corrections.md)** is the format that gets
a change applied without breaking the invariants in `project/AGENTS.md`. §14 of the packet is
that same format, and it is the one that gets *filed* — see below.

## Coming back the other way

The reviewer works at a machine that cannot open this repository, so the repo is the middleman:
a reply is pasted, filed, indexed and committed, and the next session reads it instead of
re-reading a chat log.

```sh
node tools/ingest-response.mjs inbox/_raw/2026-12-01.txt   # every block, or nothing
node tools/ingest-response.mjs --list                      # what is open
```

**[`inbox/README.md`](inbox/README.md)** is the protocol; **[`inbox/TEMPLATE.md`](inbox/TEMPLATE.md)**
is the block the reviewer copies.

## Where everything is

| File | For |
|---|---|
| `REVIEW-PACKET.md` | The whole system in one paste. Intent, constraints, architecture, data, design, failure model, weaknesses, questions. |
| `docs/how-to-send-this-to-an-agent.md` | Paste order, and what to paste when. |
| `docs/architecture.md` | Why it is shaped this way — the measurement, the split, the budget, the seams. |
| `docs/data-and-contracts.md` | The upstream payload as observed, the stored document, the route contract. |
| `docs/design-and-ui.md` | The design language, page anatomy, row evidence, the three blends, the Android app, the quiet workspace. |
| `docs/operations.md` | Cron, budget, cost meters, deploy, and what to check when it is red. |
| `docs/security-and-redaction.md` | Exactly what was removed and what a reader should distrust. |
| `docs/questions-for-review.md` | The short form of what is wanted back. |
| `docs/returning-corrections.md` | The format for sending a change back. |
| `docs/file-index.md` | Every file in `project/` with line counts and a paste tier. |
| `docs/code-map.md` | Which file in `project/` answers which question, with a send order and the pinned-snapshot warning. |
| `REVIEW-PACKET.md` §16 | Round one: which findings survived checking against the code, and what changed because of them. |
| `REVIEW-PACKET.md` §17 | Code appendix: six excerpts with the reasoning left in, and the shape of a change. |
| `docs/round-2-summary.md` | Round two reply: what was filed, resolved and corrected, and the help still needed. |
| `docs/round-3-summary.md` | Round three: the six decisions, what each one costs to build, and the one item still open. |
| `docs/round-4-summary.md` | Round four: the review-loop and board roadmap — ranked proposals, not yet built. |
| `docs/ui-findings-review.md` | A second read of the UI agent's findings: which hold, which don't, and the proposal that reverses a filed decision. |
| `docs/return-trip-review.md` | The return-leg proposal checked against the collector: what holds, and the three prerequisites.
| `REVIEW-PACKET.md` §14 | The block format a reply must come back in to be filed. |
| `inbox/README.md` | The return channel, end to end: paste → file → resolve → read in a later session. |
| `tools/ingest-response.mjs` | Files a pasted reply into `inbox/`; validates every block and writes nothing if one is malformed. |
| `tools/review-digest.mjs` | Generates a round digest — counts, decisions, open items, unanswered asks — from `inbox/`, so the summary cannot drift from the files. |

## The project in one paragraph

Frontier Airlines sells **GoWild** passes: $0.01 airfare per segment plus taxes and fees,
capacity controlled, released close to departure. The board lists every GoWild departure
from **Raleigh–Durham (RDU)** for today and tomorrow whose estimated all-in price is
**$50.00 or less**, refreshed on a schedule, at zero recurring cost, and read-only — it
never touches checkout, payment or booking. Frontier's fare endpoint is protected by
DataDome, which fingerprints the client: a Cloudflare Worker cannot fetch it, and a real
(even headless) Chromium can. That single measured fact dictates the entire architecture:
a browser collects on a schedule and writes a snapshot; the Worker only ever reads it and
renders.

## Honesty about this repository

- **It is a copy, not the live deployment.** The deployment hostname, Cloudflare KV
  namespace id, GitHub handle and the owner's identifiers are replaced with placeholders.
  No secret, token, cookie or session is present, and none ever was committed.
- **The history is not here.** This is a snapshot of a working tree, not the project's git
  history. The build log — including every wrong turn — is preserved as prose in
  `project/HANDOFF.md`, because the reasoning is worth more to a reviewer than the diffs.
- **It is a personal tool.** One user, not a product. It is not accepting contributions,
  and no license is granted. It is published to be *read* and *critiqued*.

See **[`docs/security-and-redaction.md`](docs/security-and-redaction.md)** for exactly what
was removed and why.
