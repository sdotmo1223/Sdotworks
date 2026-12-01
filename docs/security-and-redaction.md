# Security posture and redaction ledger

This repository is a **working copy of a working tree**, prepared to be read by people and
agents. This file states exactly what was removed, what was replaced, what deliberately stayed,
and what a reader should therefore distrust.

Prepared 2026-12-01. Every claim below is checkable against the copy: if a file is not in the
tree, it was not shipped.

## 1. Files that were never copied

| Path | What it held | Why it is absent |
|---|---|---|
| `.dev.vars` | `FRONTIER_COOKIE` (a Frontier session cookie, including a `datadome` token and a Navitaire session JWT — **which embeds an email address**), `BOARD_TOKEN`, `BOARD_WRITE_TOKEN` | Live credentials. A session JWT is a person, not a config value. |
| `.board-token` | the raw board token | The only thing standing between a stranger and the private page |
| `.sweep/` | per-request capture payloads from real sweeps | Raw upstream bodies; no review benefit |
| `.dry/` | a scratch directory of scripts, XML captures and logs | Contained personal identifiers and ad-hoc scripts that were never part of the project |
| `threads/` | assistant session transcripts | Conversations, not code |
| `state.json`, `state.live.json` | 66–70 KB snapshots | Real fare and route data; the packet describes the *shape* instead |
| `android/build/`, `**/*.apk` | built APKs | Build output; also the fastest way to leak an embedded fixture |
| `android/agent/.runs/` | screen recordings (~10 MB) | Recordings of a real phone screen |
| `tools/scrcpy/` | 8 MB Windows binaries | Third-party binaries, no review value |
| `android/.gradle/` | Gradle cache | Build artefact |

Every entry above is also in `.gitignore`, so a future commit cannot accidentally reintroduce
one.

## 2. Substitutions applied to the copied files

| Original | Replaced with | Files affected |
|---|---|---|
| the owner's GitHub handle | `OWNER` | `README.md`, `REPORT.md`, `HANDOFF.md`, `PLAN.md`, `wrangler.toml`, `src/dispatch.mjs`, `tools/*.ps1`, `tools/smoke.mjs`, `.github/workflows/deploy.yml`, `docs/ui-review/BRIEF.md` |
| the live Worker hostname | `rdu-gowild-board.YOUR-SUBDOMAIN.workers.dev` | `README.md`, `wrangler.toml`, tooling |
| the Cloudflare KV namespace id | `REPLACE_WITH_YOUR_KV_NAMESPACE_ID` | `wrangler.toml` |
| a host-specific security-prescan block naming a local tool path | **removed** from `AGENTS.md` | `AGENTS.md` |

Verified: a case-sensitive search for the owner's handle and the namespace id across the whole
tree returns **zero** matches.

## 3. Things that look like secrets and are not

These are deliberate test literals, and they are load-bearing — each one exists to prove that a
credential does **not** leak:

| Literal | Where | What it proves |
|---|---|---|
| `ghp_example_token_value` | `project/test/dispatch.mjs` | that the dispatch PAT never appears in a result, a log line, or a thrown error |
| `tok-abcdefgh` | `project/test/dispatch.mjs` | that the board token does not surface in an auth failure |
| `+15550000000`, `+15551111111` | `project/test/watch.mjs` | that the SMS channel reads its numbers from env, not code |
| `me@example.com`, `board@example.com` | `project/test/watch.mjs` | same, for email |
| `onboarding@resend.dev` | `src/push.mjs`, `README.md` | Resend's own documented default sender — a public constant, not a key |

Nothing in the tree can be used to authenticate to anything.

## 4. What deliberately stayed, and why

- **The architecture, in full.** How collection is shaped, why the Worker cannot scrape, the
  request budget, the shard rotation, the recovery gate — all of it. Hiding the design would
  defeat the point of the exercise and would not protect anything: the design is not the
  credential.
- **The failure catalogue.** `FAILURES.md` names real outages with real dates. That is the most
  valuable document in the project for a reviewer and it contains no credential.
- **The data *shapes*.** Field names, sentinels (`-1`), seat strings, duration grammar, blackout
  prices. These describe a public website's behaviour, not a private one.
- **The security reasoning itself**, including where the model is weak (one bearer token, one
  user, no rate limiting worth the name). A reviewer cannot assess a threat model they cannot
  see.

## 5. Residual risk, stated plainly

1. **The working repository has always been public.** This copy therefore adds surface only in
   the sense of making the design easier to find. No secret has ever been committed to either.
2. **The token model is thin by construction.** One long random bearer token in a path, a
   separate write token, and an origin-scoped public path. That is the entire authorisation
   model, and it is appropriate for one user and unacceptable for two. It is listed as a known
   weakness rather than defended.
3. **Packaging is a disclosure event.** Preparing a copy means reading credential files on the
   owner's own machine. Treat any packaging session the way you would treat a secret rotation
   trigger: after repackaging, rotate the board tokens and the Frontier session. The tokens are
   cheap to rotate and the cookie is disposable by design (`0 pairs` is a supported mode).
4. **Screenshots are content.** The design PNGs in `project/docs/` were captured from the
   owner's own device. They show the board, not the owner — but a screenshot is a picture of a
   whole screen, so treat new ones with the same care as code (`android --es capture` exists
   specifically so a design capture does not include the owner's notifications).

## 6. What a reader should distrust

Be sceptical of these, in this order:

- **"$0".** True at the time of writing, under a specific combination of free tiers that the
  providers control. `docs/operations.md` states the meters; any of them can change.
- **The freshness numbers.** They are measurements of a scheduler that is *not* reliable by
  design. Every figure in the packet was measured on the date given, and the underlying
  behaviour was measurably different a week earlier.
- **The route count (14).** Verified against two sources on 2026-11-02. Route changes are
  announced faster than they are flown; BUF is announced and not operating.
- **Any price.** Every price is labelled an estimate because the payload has no tax or fee
  field. The label is the honest part, not the number.
