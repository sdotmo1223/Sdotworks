# Inbox index

Filed responses from the reviewer. Maintained by `tools/ingest-response.mjs` — do not edit
by hand; run `node tools/ingest-response.mjs --reindex` after resolving one.

13 filed, 3 open.

| Filed | Id | Kind | Area | Severity | Status | Claim |
|---|---|---|---|---|---|---|
| 2026-12-01 | `partial-schema-drift-bypasses-classify-failure` | correction | collection | important | accepted | classifyFailure only detects total parse failure, so a partial Frontier schema change (e.g., renaming goWildFareSeatsRemaining or duration)… |
| 2026-12-01 | `q1-keep-worker-cron-drop-github-recovery` | answer | architecture | important | accepted | Q1: Keep the Worker Cron Trigger calling GitHub workflow_dispatch as the sole $0 recovery mechanism, and delete GitHub's 5,20,35,50 recover… |
| 2026-12-01 | `q2-owner-device-collection-tradeoffs` | answer | architecture | note | done | Q2: Moving collection to an owner-owned device eliminates GitHub's cron-dropping and public-repo requirement, but breaks unattended reliabi… |
| 2026-12-01 | `q3-kv-outbox-race-not-state-doc` | answer | data | important | done | Q3: The watch-vs-ingest race on state:rdu is already eliminated by separate keys, but o: has a real read-modify-write race between ingest e… |
| 2026-12-01 | `q4-unlabelled-leave-by-claim` | answer | interface | important | accepted | Q4: Rendering a bare 'leave by HH:MM' on every row implies live traffic, origin distance, and TSA wait knowledge that the data does not hav… |
| 2026-12-01 | `q5-left-vs-sold-out-gap-on-zero-seats` | answer | interface | important | accepted | Q5: The left-vs-sold-out distinction is sound for departed flights, but calling goWildFareSeatsRemaining === 0 'sold out' still overstates… |
| 2026-12-01 | `q6-ship-b-thumb-skip-a-deck` | answer | design | important | open | Q6: Ship B · Thumb directly after server-side log coalescing, skipping A · Deck so you do not build and then discard a top-spine navigation… |
| 2026-12-01 | `q7-recessive-log-coalescing-preserve-worst-state` | answer | design | nice-to-have | open | Q7: Group the recessive log by (dest, kind, date) rather than (dest, kind, state) so a failing delivery and an earlier success for the same… |
| 2026-12-01 | `q8-android-theme-switch-keep-with-escape-hatch` | answer | design | nice-to-have | open | Q8: Theme-as-the-only-switch is a strong zero-chrome decision for a one-user app, provided a hidden developer/power-user gesture (e.g., lon… |
| 2026-12-01 | `q9-next-10x-empirical-survival-and-release-hints` | idea | data | important | accepted | Q9: Compute per-(dest, weekday) median fare-survival duration and typical release hour from the existing history and fares ledgers to answe… |
| 2026-12-01 | `query-string-token-still-in-docs` | correction | docs | important | done | Live docs and runbooks still pass credentials via ?token= query strings despite the packet stating query-string tokens were banned and repl… |
| 2026-12-01 | `recessive-log-overclaims-shown` | correction | interface | important | done | The proposed recessive log copy 'delivered · shown' claims device display visibility that an HTTP 201 from the Web Push service cannot prov… |
| 2026-12-01 | `reject-d1-migration-unless-write-cap-hit` | rejected | data | note | done | Migrating state:rdu from KV to Cloudflare D1 is rejected at one user because it adds SQLite schema migrations and a new operational surface… |
