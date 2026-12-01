---
id: q2-owner-device-collection-tradeoffs
filed: 2026-12-01
kind: answer
area: architecture
severity: note
confidence: high
invariants: I4, I9
status: done
claim: "Q2: Moving collection to an owner-owned device eliminates GitHub's cron-dropping and public-repo requirement, but breaks unattended reliabi…"
source: pasted review response
---

# Q2: Moving collection to an owner-owned device eliminates GitHub's cron-dropping and publ…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Q2: Moving collection to an owner-owned device eliminates GitHub's cron-dropping and public-repo requirement, but breaks unattended reliability and introduces residential-IP rate-limit risk.

## EVIDENCE

What gets better: real cron reliability (cron/systemd/launchd), no 2–3 minute Chromium cold-start, and the repo can go private. What breaks: the laptop sleeps or travels (creating silent multi-hour outages), residential IP reputation is static rather than rotating across Azure runner pools (making DataDome blocks sticky across sweeps), and running on the owner's phone conflicts with Doze mode and I9 (quiet workspace / battery drain).

## CHANGE

Keep collection on GitHub Actions public runners; do not move collection to the owner's laptop or phone unless a dedicated always-on host with a stable power/network SLA already exists at $0 marginal cost.

## BREAKS

none

## UNKNOWNS

Whether Frontier's DataDome ruleset treats residential IPs more leniently or more harshly than GitHub Actions Azure IP ranges over sustained 14-request ticks.

## ASKS

none

## Resolution

Agreed; no change. Collection stays on public GitHub runners: §2 already justifies the public
repo, and I9's quiet-workspace rule is the same reason the phone is not a collector. The
residential-IP point is one the packet had not stated and now could — it is the strongest
argument against the laptop, stronger than the sleep problem. Noted, not acted on.
