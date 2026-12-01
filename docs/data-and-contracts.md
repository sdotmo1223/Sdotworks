# Data and contracts

Read with `project/collector/parse.mjs` open — that file *is* the upstream contract, in the
code that reads it.

## 1. The upstream payload, as observed

| Field / behaviour | Reality | Code response |
|---|---|---|
| `goWildFare` | The **full** GoWild price. **No tax or fee field exists anywhere** in the payload. | Always labelled **"estimated all-in"**. Never presented as a verified total. |
| `goWildFareSeatsRemaining` | `null` **or the string** `"3 Seats Left!"` — never a number | `normalizeSeats()`; `0` must survive as "sold out" |
| `isGoWildFareEnabled: false` | accompanied by `goWildFare: -1` | filter on `> 0`, so `-1` can never render as a price |
| `duration` | free text, e.g. `"1 day(s) 5 hrs 26 min"` | `durationMinutes()`; next-day arrivals flagged `+1` |
| `dateMessage` | `null` **even on a blackout** | blackouts come from a calendar, price is the secondary signal |
| Non-operating day | `journeys: [ … ]` with `flights: []` — a *successful* empty response | distinct from a DataDome redirect; this is what makes an honest "no flights" possible |
| Blackout pricing | observed **$317.96** for every GoWild seat, on 2026-11-24 | `Peak Day Charge $79+` |

### The price model, stated precisely

GoWild is **$0.01 airfare per segment plus taxes, fees and charges** (Frontier T&C §14). It is
**not** a dynamic percentage discount. Frontier puts domestic taxes at roughly $15.40; the
cheapest all-in seen is **$15.41** nonstop and **$25.21** one-stop.

The ratio against `standardFare` is therefore a **by-product the board measures**, never a rate
Frontier applies. Do not build a feature that assumes GoWild is "N% off".

Availability is **capacity controlled per flight** — "not all Frontier flights will be
available", "first-come, first-served", "last seat availability is not guaranteed", and no seat
count per flight is published. Time-of-day release behaviour is **undocumented**; the board's
hour table is the only evidence that exists, which is why it is always printed with its
denominators.

## 2. The stored document

One KV key per profile: **`state:rdu`** (and `state:lga`, `state:phl`, unused). Single JSON
document. Last-write-wins.

| Field | Written by | Read by | Bound |
|---|---|---|---|
| `sweeps` | collector, merged | board, alerts, history | current window |
| `coverage` | collector | `buildCoverage()` → per-route age | 14 routes |
| `history` | `recordObservation()` | frequency, timing, ledger | `HISTORY_CAP` |
| `firstSeen` | `recordFirstSeen()` | lead-time model | capped at **800 keys**, oldest dropped |
| `fares` | `src/pricing.mjs` | flip analysis, ratio | bounded |
| `schedule` | `src/schedule.mjs` | weekday matrix, stable-vs-rotating | matrix |
| `lastAttempt` | `buildLastAttempt()`/`applyAttempt()` | the board's "dead tick" vs "last good sweep" distinction | single |
| `lastShard` | `nextShard()` | rotation | single |
| `lastError`, `aborted`, `updatedAt` | collector | every failure banner | single |

Separate keys, never in the same document:

| Key | Contents |
|---|---|
| `w:<profile>:<DEST>` | one watch: scope, channels, last observation, last event |
| `o:<profile>` | the delivery outbox: entries, attempts, DEAD tombstones |
| `subs` | Web Push subscriptions (endpoint + keys), per device |

**Why watches and outbox are separate keys:** a watch write happens from a phone at any
moment; an ingest write happens from CI. Putting them in one document would make a glance at
the board able to clobber a snapshot.

## 3. The write budget

KV Free = **1,000 writes/day**, **1 write/second/key**.

| Write | Frequency | Total |
|---|---|---|
| snapshot (digest-gated) | once per sweep, only if anything parsed | ~96/day at a real 15-min cadence |
| `history` row | only on a **digest change** | bounded by real change |
| watch / outbox | only on user action or an event | bounded |
| `lastAttempt` | once per sweep attempt | folds into the snapshot write |

The digest gate is the entire reason `src/history.js` exists: without it an unchanged board
would burn thousands of writes/day and the free tier would close the door.

## 4. The interface contract (routes)

| Route | Method | Credential | Notes |
|---|---|---|---|
| `/s/<TOKEN>` | GET | board token in the **path** | full page; bells, watch strip, log, PWA |
| `/rdu` | GET | none | public board; **no bells** (a notification needs an owner) |
| `/api/board` | GET | read token | JSON |
| `/api/ingest` | GET | read token | raw stored state |
| `/api/ingest` | POST | **write** token | `?dryRun=1` proves the credential, writes nothing; `?profile=` selects the key |
| `/api/push/key` | GET | none | the VAPID public half, so a device can enrol itself |
| `/api/push/subscribe` | POST | read token | enrol / remove a device |
| `/api/push/test` | POST | read token | proof of the whole path |
| `/api/push/state` | GET | read token | enrolled devices, when each last succeeded |
| `/api/dispatch` | GET/POST | read token / cron | the stale-board gate; reports its decision |

**Two tokens, not one.** The collector holds only the write token; the phone holds only the
read token. A leaked phone URL cannot overwrite the board; a leaked CI credential cannot read
the watch list.

**The page token is in the path; the API prefers a header.** Query strings reach logs,
`Referer` headers and shell history. The ingest endpoints accept **only** `Authorization:
Bearer` — a `?token=` there is a `401`. The read routes (`/api/board`, `/api/push/*`,
`/api/dispatch`, `/api/watch`) still accept a query token for compatibility and the Worker
marks such responses `Deprecation: true` plus a `Warning: 299` header, so the header form is
what gets adopted. The earlier claim here that `?token=` had been removed everywhere was wrong:
the split covers ingest, not reads. The review that first caught the query string is recorded in
`project/docs/ui-review/BLEND.md` §2 item 5.

## 5. The upstream-to-row mapping

```
journeys[]            one per itinerary option
  flights[]           segments; length-1 ⇒ "Nonstop"
    dep / arr         local strings; arr may be next-day ⇒ flag "+1"
    duration          free text ⇒ durationMinutes()
    goWildFare        full price, > 0 or -1
    seatsRemaining    null | "3 Seats Left!"
    isGoWildFareEnabled
```

→ one row: `{date, dest, dep, arr, dur, stops, seats, allin, fetchedAt}`

Row honesty fields, all rendered:

- `checked ≤ N min` — when *this* row was fetched, not when the board was.
- `carried from HH:MM ET` — a row inherited from an earlier tick, with its real fetch time.
- withheld fare — a fare older than 180 min is **not shown**, and the date says when it was
  last checked. An old price is a memory, not an offer.

## 6. The contract with the future

Three places where a schema change would be felt, in order of blast radius:

1. **`collector/parse.mjs`** — if Frontier renames a field, `classifyFailure` sees "nothing
   parsed", the board keeps its previous snapshot and shows `lastError`. Fails **visibly**,
   which is the design. Nothing detects a schema change *proactively*; that is a known gap.
2. **`src/board.js`** — the status machine. `test/shapes.mjs` walks eleven payload shapes plus a
   120-blob fuzz and requires a visible reason from each.
3. **`src/render.js`** — consumes statuses, never raw payload. Rows never see upstream fields.

The rule that keeps this stable: **upstream shapes stop at `parse.mjs`.** Anything downstream
speaks in normalised rows and statuses only.
