# Operations

What runs, when, what it costs, and what to do when it is red.

## What is scheduled

| Workflow | Trigger | Does |
|---|---|---|
| `sweep.yml` | `cron */15`, a recovery entry at `5,20,35,50`, and `workflow_dispatch` | `npm run lint` → install Chromium → `node collector/collect.mjs` → POST `/api/ingest` |
| `deploy.yml` | `push` to `main` touching `src/**`, `collector/**`, `wrangler.toml`, `package*.json`; plus manual | runs the gates, then `wrangler deploy` |

Two properties of `sweep.yml` that are load-bearing:

- **`npm run lint` runs before Chromium install.** On 2026-11-04 a `no-undef` defect
  (`boardRows is not defined`) survived `node --check`, spent all 42 Frontier requests, and
  then failed before writing. Lint now costs zero requests.
- **One concurrency group.** Exactly one process ever touches Frontier. This is the third line
  of defence behind the request budget and the collector's own abort.

`deploy.yml` exists because the two halves could drift: CI wrote fresh snapshots every tick
while the rendering code only went live when somebody remembered to run `wrangler deploy`, so a
merged fix could sit unshipped for days while the board served old logic. It runs the gates
first, so it cannot deploy a red tree. **No new secret** — it reuses `CF_API_TOKEN` and
`CF_ACCOUNT_ID`.

Two older workflows (`board.yml`, `lga.yml`) were deleted on 2026-11-11: both were
`disabled_manually` and both presented the read token to a write endpoint, so re-enabling
either could only fail.

## The external nudge

GitHub drops `schedule` events under load, and a dropped event leaves **no run to recover
inside** — a gate evaluated within a run cannot fire. Measured 2026-11-11: three consecutive
recovery slots produced no run record at all while the boards sat 6–9 hours stale.

The Worker therefore carries a Cloudflare **Cron Trigger every 15 minutes**:

| Condition | Action |
|---|---|
| board age < 40 min | nothing |
| board age ≥ 40 min, last dispatch < 10 min ago | nothing (cooldown) |
| board age ≥ 40 min, cooldown clear | `workflow_dispatch` with an `Actions: write` PAT |
| `GH_DISPATCH_TOKEN` unset | clean no-op that logs the reason; sweep continues on GitHub's own schedule |
| age unreadable | dispatch — a missed tick is the failure being removed |

A rejected dispatch **does not burn the cooldown**, so the next tick retries. The token never
appears in a result or a log line. `GET /api/dispatch` with `Authorization: Bearer` runs the
same gate by hand and answers with what it decided and why.

## Cost, in the units the free tier counts

| Meter | Limit | Used |
|---|---|---|
| Workers requests | 100,000/day free | a personal page: trivial |
| KV reads | 100,000/day free | one per render |
| KV writes | **1,000/day free** | ~1/sweep (digest-gated) + 1/history-change |
| KV write rate | 1/sec/key | never approached — one writer |
| Actions minutes | unmetered for **public** repos | ~3 billed min per sweep |

The KV write budget is why the board is digest-gated. If that gate were removed, a quiet board
would burn thousands of writes/day and the free tier would close the door — silently, which is
the exact failure class this project exists to prevent.

## Deploy

```bash
npm install
npx wrangler kv namespace create BOARD      # paste the id into wrangler.toml
npx wrangler secret put BOARD_TOKEN         # any long random string (read)
npx wrangler secret put BOARD_WRITE_TOKEN   # the collector's credential (write)
npx wrangler deploy
```

Then the collector needs only:

| Name | Kind | Value |
|---|---|---|
| `BOARD_INGEST_URL` | repo variable | `https://<worker>.workers.dev/api/ingest` |
| `BOARD_WRITE_TOKEN` | repo secret | the same write token |

**No Cloudflare credential is needed by the collector** on this path — the Worker owns the KV
write. The legacy direct-KV path (`CF_API_TOKEN` + `CF_ACCOUNT_ID` + `CF_KV_NAMESPACE_ID`) still
works, but **watches are not evaluated on it**: that path has no notification hook. It is
documented rather than prevented.

Push keys, generated once, private half never committed:

```bash
node -e "…generateKeyPairSync('ec',{namedCurve:'prime256v1'})…"   # prints public point, then d
npx wrangler secret put VAPID_PUBLIC
npx wrangler secret put VAPID_PRIVATE
```

Optional channels: `RESEND_API_KEY` + `ALERT_EMAIL` (+ `ALERT_FROM`) for email;
`TWILIO_ACCOUNT_SID` + `TWILIO_AUTH_TOKEN` + `TWILIO_FROM` + `ALERT_PHONE` for text. **Twilio is
not free**, so text stays off until deliberately added.

## Local

```bash
npm run collect                 # writes state.json when no credentials exist
npx wrangler dev                # http://localhost:8787
npm test                        # 27 suites
npm run stress                  # 70 adversarial checks
npm run lint                    # no-undef — the class node --check cannot see
node tools/render-state.mjs     # board.html from a real snapshot
```

`BOARD_TOKEN` lives in `.dev.vars` locally. Nothing else is secret.

## Verifying a deployment, in the order that actually finds problems

1. `GET /api/ingest` with `Authorization: Bearer <BOARD_TOKEN>` — is there a snapshot at all?
   (The ingest endpoints accept **only** the header; `?token=` is a `401` here.)
2. `POST /api/ingest?dryRun=1` with `Authorization: Bearer <BOARD_WRITE_TOKEN>` — does the write
   credential work, without spending a sweep?
3. `GET /api/board?token=…` — is the JSON well-formed and are all fares ≤ ceiling?
4. `GET /s/<token>` — does the page render, and does the emitted script parse?
5. `POST /api/push/test?token=…` — does a notification land **and open the board**? A `201`
   means accepted, not shown.
6. `GET /api/dispatch?token=…` — does the stale gate decide correctly and report why?
7. `node tools/smoke.mjs` — live page loads, emits its script, logs no console errors.

Read routes (`/api/board`, `/api/push/*`, `/api/dispatch`) still accept `?token=` and mark the
response `Deprecation: true` with a `Warning: 299` header; the header form is the one to adopt.

## When it is red

`MONITOR.md` is the runbook; `FAILURES.md` is the catalogue of every failure seen, why the first
look missed it, and the four patterns behind them. The drill for each state:

| Symptom | First check | Then |
|---|---|---|
| red "No data yet" | did any sweep ever write? | `GET /api/ingest`; check the workflow's last run log |
| amber stale | board age vs 180 min | Actions → is the cron delivering at all? Check the run **records**, not the green badge |
| all routes blocked | is the warm-up URL still the booking **root**? | a 404 in 1,728 bytes looks like a block and is not |
| some routes failed | per-route `coverage` | was it two refusals in a row (abort) or a single refusal? |
| half carried | rotation is healthy | carried rows are the design, not a fault — read `carriedAt` |
| blackout | the calendar in `src/routes.js` | price is the secondary signal ($317.96 observed) |
| watch silent | **Watch delivery failing** banner | then OS notification permission for the WebAPK: `adb shell cmd appops get org.chromium.webapk.* POST_NOTIFICATION` — `ignore` means Android is dropping them, not the Worker |

The single most misleading green in this system: **a recovery run that exists is not evidence
the cron is delivering.** The scheduler is measured by the gaps between runs, not by the
success of the runs that happened.

## Rolling back

The rule (`PLAN-WEEK.md`): **a change that makes the board worse than the previous snapshot is
reverted in the same session, not patched forward.** The board is a memory: it can survive a bad
deploy (the snapshot is in KV, not in the code), but it cannot survive a bad *write*. So the
rollback target is always "the deploy that last wrote a snapshot the page could render".

Deploy rollback is `wrangler rollback` or re-running `deploy.yml` on the previous commit; the KV
document is untouched by either.
