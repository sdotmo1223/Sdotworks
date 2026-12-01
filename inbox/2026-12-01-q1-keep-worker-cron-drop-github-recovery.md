---
id: q1-keep-worker-cron-drop-github-recovery
filed: 2026-12-01
kind: answer
area: architecture
severity: important
confidence: high
invariants: I4
status: accepted
claim: "Q1: Keep the Worker Cron Trigger calling GitHub workflow_dispatch as the sole $0 recovery mechanism, and delete GitHub's 5,20,35,50 recover…"
source: pasted review response
---

# Q1: Keep the Worker Cron Trigger calling GitHub workflow_dispatch as the sole $0 recovery…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Q1: Keep the Worker Cron Trigger calling GitHub workflow_dispatch as the sole $0 recovery mechanism, and delete GitHub's 5,20,35,50 recovery cron entry.

## EVIDENCE

Placing the trigger on Cloudflare aligns failure domains: if Cloudflare is down, the board is unreachable anyway, whereas an external ping service (e.g., cron-job.org) adds a third failure domain and credential copy that can die silently while both Cloudflare and GitHub are healthy. A browser extension on the owner's phone fails whenever the phone sleeps, loses signal, or Doze suspends background tabs, and a small always-on box breaks the $0 hardware/power constraint. Meanwhile, GitHub's second cron (5,20,35,50) sits in the same congested queue that dropped three consecutive slots on 2026-11-11.

## CHANGE

In .github/workflows/sweep.yml, remove the 5,20,35,50 schedule trigger once GH_DISPATCH_TOKEN is verified live on the Worker Cron Trigger, keeping only the primary */15 cron and workflow_dispatch.

## BREAKS

none

## UNKNOWNS

Whether Cloudflare's free-tier Cron Trigger experiences any multi-minute drift or silent skips over a 30-day window on this account.

## ASKS

A 7-day log of Worker scheduled() executions vs. actual workflow_dispatch starts to confirm zero silent skips on Cloudflare's side.

## Resolution

Accepted in principle, deferred on evidence. The Cron Trigger is already configured
(`project/wrangler.toml:41-42`), but whether `GH_DISPATCH_TOKEN` is set on the live Worker is
not verifiable from this copy, and `maybeDispatch()` is a documented no-op without it — so
removing the `5,20,35,50` entry before the out-of-GitHub path is measured would leave zero
recovery. The 7-day `scheduled()` log in ASKS is the gate: `GET /api/dispatch` already returns
`dispatched` plus the reason, so one curl a day answers it. Recorded in `REVIEW-PACKET.md`
§16.4.
