# Returning corrections

Corrections are wanted. They are also the easiest way to break this system, because the
project's value comes from nine invariants (see `project/AGENTS.md`) and a well-meaning
"improvement" usually violates one.

So: send corrections in this shape. It costs the reviewer a few lines and saves a
debugging session.

## The format

```
AREA:        <architecture | data | interface | collection | design | docs>
CLAIM:       <one sentence: what is wrong, or what should change>
EVIDENCE:    <why: a measurement, a file:line, a counter-example, or a rule of the platform>
CHANGE:      <the smallest edit that fixes it — file or doc, and what it becomes>
BREAKS:      <which invariant this touches, if any, or "none">
UNKNOWNS:    <what you could not verify from what you were given>
```

That is the whole protocol. `BREAKS: none` is a fine answer; it is also the answer most
worth double-checking.

## Why each field exists

| Field | Because |
|---|---|
| `AREA` | Routes the correction to the right reader instead of re-litigating the whole design. |
| `CLAIM` | One sentence. A correction that needs a paragraph to state is usually two corrections; split it. |
| `EVIDENCE` | The project's whole culture is "measured, not assumed". A change with no evidence gets deferred indefinitely — see `project/FAILURES.md`. |
| `CHANGE` | Makes the correction applicable without a conversation. "This is suboptimal" cannot be applied. |
| `BREAKS` | The nine invariants are load-bearing. Naming the one you touch is how a deliberate exception gets made deliberately. |
| `UNKNOWNS` | Lets the owner see the edge of what the reviewer could actually verify from pasted text. This is the most useful field and the most often skipped. |

## Rules that apply to any accepted change

1. **Never break an invariant silently.** If a change requires it, say so in `BREAKS` and say
   what replaces the guarantee.
2. **A new failure state needs a rendering.** A change that can produce an unexplained empty
   screen is rejected regardless of how good the idea is.
3. **A new claim in the interface needs data behind it.** If the page will say a number, the
   number must be measured, sampled with its denominator, or labelled an estimate.
4. **No new recurring cost.** $0 is a hard constraint, not a preference.
5. **Politeness does not trade against freshness.** Do not propose more requests per tick,
   parallelism, or retries as a fix for a scheduling problem.
6. **A doc that names a path must name a real one.** `tools/doc-lint.mjs` fails the build
   otherwise, so a correction that renames a file must rename its references too.

## Worked example

```
AREA:        collection
CLAIM:       The 40-minute recovery gate is dead code whenever GitHub drops the schedule
             event, so it cannot be the freshness fix it reads as.
EVIDENCE:    2026-11-11: recovery slots at 16:35, 16:50 and 17:05Z produced no run record
             at all while all three boards sat 6-9 hours stale. A gate evaluated inside a
             run cannot observe a run that does not exist.
CHANGE:      Already partially applied: the Worker Cron Trigger dispatches workflow_dispatch.
             The doc in project/AGENTS.md ("Hard limit of that design") says this; make
             project/PLAN.md stop implying the second cron entry is the fix.
BREAKS:      none - the gate stays as a second line of defence, it just stops being described
             as the primary one.
UNKNOWNS:    Whether the Cloudflare Cron Trigger is equally subject to coalescing; not
             measured. A 15-minute Worker cron has not yet been observed dropping a tick.
```

## What happens to an unformatted correction

It gets read, and usually deferred. That is not a judgement on the idea — it is that an
unformatted correction cannot be verified against the invariants, and this project would
rather keep a known weakness than acquire an unknown one.
