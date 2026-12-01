---
id: r2-b-thumb-banners-below-one-line-masthead
filed: 2026-12-01
kind: answer
area: design
severity: nice-to-have
confidence: high
invariants: I1
status: accepted
claim: "In B · Thumb, keep the masthead strictly one line and render active failure banners in a dedicated full-width stack immediately below the m…"
source: pasted review response
---

# In B · Thumb, keep the masthead strictly one line and render active failure banners in a…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

In B · Thumb, keep the masthead strictly one line and render active failure banners in a dedicated full-width stack immediately below the masthead rather than wrapping inside it.

## EVIDENCE

Wrapping banners inside a one-line masthead on 412 px compresses the origin, freshness timestamp, and alert count, and risks truncating actionable copy like wrangler secret put commands. A full-width banner stack directly below the masthead costs 0 px when healthy (preserving the ~333 px first-fare target) and lets two simultaneous banners (e.g., stale + watch failing) stack cleanly at 2 lines max per banner without breaking masthead alignment.

## CHANGE

In the B · Thumb spec (project/docs/ui-review/BLEND.md) and src/render.js implementation, place a dedicated .banner-stack container directly beneath the single-line .masthead with compact vertical padding and max-2-line copy per banner.

## BREAKS

none

## UNKNOWNS

Exact vertical pixel height of two stacked banners plus the borderless Best Move on 412 x 915 (S23) when the bottom dock is fixed.

## ASKS

none

## Resolution

Accepted. It answers the round-two question without the screenshot: the banner stack sits below
the masthead, so the healthy state still reaches the ~333 px first fare and a two-banner state
grows downward instead of compressing identity. The spec change belongs in `BLEND.md` §4 (B ·
Thumb) with the row anatomy; the implementation is a `.banner-stack` container under the
masthead in `render.js`. The pixel height remains unmeasured — the S23 is the only place it can
be measured, and that measurement is still outstanding.
