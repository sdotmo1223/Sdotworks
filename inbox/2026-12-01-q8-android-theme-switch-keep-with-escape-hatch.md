---
id: q8-android-theme-switch-keep-with-escape-hatch
filed: 2026-12-01
kind: answer
area: design
severity: nice-to-have
confidence: medium
invariants: unspecified
status: open
claim: "Q8: Theme-as-the-only-switch is a strong zero-chrome decision for a one-user app, provided a hidden developer/power-user gesture (e.g., lon…"
source: pasted review response
---

# Q8: Theme-as-the-only-switch is a strong zero-chrome decision for a one-user app, provide…

> Filed by `tools/ingest-response.mjs` from the reviewer's pasted reply.
> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.
> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.

## CLAIM

Q8: Theme-as-the-only-switch is a strong zero-chrome decision for a one-user app, provided a hidden developer/power-user gesture (e.g., long-press on the masthead) lets the owner preview the other skin without flipping the whole phone's OS theme.

## EVIDENCE

REVIEW-PACKET.md §9.2 already documents forcedTheme=null in logcat, proving the override hook exists in code. Keeping no visible control preserves the print-sleeve / split-flap aesthetic with zero preference UI, while a non-persisted long-press toggle solves the one annoyance where a light-mode user never sees FLAP.

## CHANGE

Keep system theme as the default with zero visible switcher chrome; optionally wire a session-only long-press on the masthead to cycle forcedTheme (null -> dark -> light) without adding a settings screen.

## BREAKS

none

## UNKNOWNS

Whether the owner ever wants to inspect FLAP in daylight or prefers strict OS-theme coupling.

## ASKS

none

## Resolution

_Not resolved yet._
