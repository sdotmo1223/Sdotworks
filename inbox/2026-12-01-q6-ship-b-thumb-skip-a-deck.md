---
id: q6-ship-b-thumb-skip-a-deck
filed: 2026-12-01
kind: answer
area: design
severity: important
confidence: medium
invariants: unspecified
status: done
claim: "Q6: Ship B · Thumb directly after server-side log coalescing, skipping A · Deck so you do not build and then discard a top-spine navigation…"
source: pasted review response
---

# Q6: Ship B · Thumb directly after server-side log coalescing, skipping A · Deck so you do…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Q6: Ship B · Thumb directly after server-side log coalescing, skipping A · Deck so you do not build and then discard a top-spine navigation bar.

## EVIDENCE

On the target 412 px phone, B · Thumb puts the first fare at ~333 px vs. ~528 px for A · Deck—a ~195 px gain that keeps the answer above the fold even when a stale or partial-failure banner is active—while placing Board · Log · Notes in the one-handed thumb arc without hiding fares behind a tab. What it gives up: fixed bottom-dock complexity (env(safe-area-inset-bottom), dynamic 100dvh chrome, and scroll-margin-bottom for ?focus=) plus tighter horizontal space in the one-line masthead for stacked status banners.

## CHANGE

Update project/docs/ui-review/BLEND.md rollout order from "A, then B, hold C" to "log coalescing, then B · Thumb, hold C", and add a focusRow scroll-margin-bottom check to test/updates.mjs.

## BREAKS

none

## UNKNOWNS

How B · Thumb's one-line masthead behaves when both the amber stale banner and the watch-delivery-failing banner render simultaneously on 412 px.

## ASKS

A 412 px screenshot of B · Thumb with two stacked failure banners active.

## Resolution

Answered in round two by `r2-b-thumb-banners-below-one-line-masthead`: skip A · Deck, ship B ·
Thumb, and solve the two-banner case with a full-width stack under the masthead rather than
wrapping inside it. §16.5 already noted that the coalescing this block wanted to sequence first
shipped on 2026-11-13, so the rollout order is simply B · Thumb, then C whenever it is wanted.
