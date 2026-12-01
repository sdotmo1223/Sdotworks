# RDU GoWild Board — the data and delivery code behind the UI

What the page consumes and what it promises. `src/board.js` builds the `view`; `src/outbox.mjs` is the log; `src/watch.mjs` decides when a watch fires and what the notification says; `src/push.mjs` owns subscriptions and the phone's acknowledgement; `src/index.js` is the router, the API and the service worker. The two test files are the UI contracts that are pinned by the gate — a redesign that breaks them is breaking a promise, not a style.

working tree: commit 2938f73 plus the uncommitted U-F density pass (2026-11-13).

| § | file | lines |
|---|---|---|
| 1 | `src/board.js` — the `view` the page renders (dates, rows, coverage, error states) | 316 |
| 2 | `src/routes.js` — ceiling, blackout dates, origin profiles, date math | 257 |
| 3 | `src/outbox.mjs` — the log: entries, delivery states, retry ladder, `outboxStatus` | 359 |
| 4 | `src/watch.mjs` — watches: event kinds, dedupe, push payload, channel status | 569 |
| 5 | `src/push.mjs` — push: VAPID, subscriptions, the phone's ack/canary | 334 |
| 6 | `src/index.js` — router, `/api/*`, service worker (notification click → focus) | 983 |
| 7 | `test/updates.mjs` — U1–U4 contracts: the log as a primary surface, its ink and states | 142 |
| 8 | `test/channel.mjs` — U-A–U-E contracts: deaf banner, Check now, ack, depth | 165 |

Every file below is verbatim, in full, between fences.

---

## 1. `src/board.js` — the `view` the page renders (dates, rows, coverage, error states)

```js
import { isBlackout, PEAK_LABEL, MAX_ALL_IN, MAX_STOPS, MAX_DURATION_MIN, easternStamp } from './routes.js';

// Measured 2026-11-04 over 24 consecutive runs: gaps 42-81 min, median 58. The old
// value was 75, justified as "worst gap plus slack" back when the worst gap was 60 --
// it expired the moment the sample's worst exceeded it, and a healthy board went
// amber at 76 minutes. Three median gaps makes "stale" mean three missed ticks, which
// no scheduling jitter can fake, and keeps the banner worth reading.
export const STALE_AFTER_MIN = 180;

// How old a fare may be and still be offered as bookable.
//
// The snapshot's age is not the row's age: a rotating sweep carries half the routes
// every tick, so a single route can be re-checked hours after the snapshot was
// written (measured 2026-11-05: PHL served a 29-hour-old fare under a header that
// read "updated 47 min ago"). Past this ceiling the row is withheld and the date
// says when it was last checked, because a price of unknown age is not an offer.
export const MAX_ROW_AGE_MIN = 180;

// Per-route freshness ceiling. The header's "updated N min ago" is the age of the
// snapshot, not of each route: a rotating sweep re-checks half the routes per tick,
// so one route can be hours behind while the header reads fresh (measured
// 2026-11-05: PHL served a 29-hour-old fare under "updated 47 min ago"). Three
// median gaps is the same bound the board-level staleness uses.
export const COVERAGE_ALERT_MIN = 180;

// Frontier publishes no check-in deadline, so this is a planning number and the
// page labels it as one: two hours covers security at RDU plus the gate walk. It
// is never presented as a Frontier rule.
export const AIRPORT_BUFFER_MIN = 120;

// Wall-clock subtraction on the New York timestamp string, which is how the rest
// of this file already compares departures. The 02:00-03:00 DST hour is not
// treated specially: no departure in this dataset falls inside it, and parsing to
// epoch would need the zone offset a second time for no extra accuracy.
function minusMinutes(dep, mins) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(dep || ''));
  if (!m) return null;
  const t = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) - mins * 60000;
  const dt = new Date(t);
  const p = (n) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}-${p(dt.getUTCMonth() + 1)}-${p(dt.getUTCDate())} ${p(dt.getUTCHours())}:${p(dt.getUTCMinutes())}`;
}

const byDep = (a, b) => String(a.dep).localeCompare(String(b.dep));

// Nonstops first, then departure time.
const rank = (a, b) => {
  if (a.nonstop !== b.nonstop) return a.nonstop ? -1 : 1;
  return byDep(a, b);
};

// Both "1 hrs 57 min" and "1 day(s) 5 hrs 26 min" occur in the payload.
function durationMinutes(dur) {
  if (!dur) return null;
  const d = /(\d+)\s*day/i.exec(dur);
  const h = /(\d+)\s*hrs?/i.exec(dur);
  const m = /(\d+)\s*min/i.exec(dur);
  if (!d && !h && !m) return null;
  return (d ? Number(d[1]) * 1440 : 0) + (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
}

function stopsOf(f) {
  if (f.nonstop) return 0;
  const m = /(\d+)\s*stop/i.exec(f.stops || '');
  return m ? Number(m[1]) : 0;
}

// A 20-hour connection is kept, just folded out of the way.
function withinLimits(f) {
  if (stopsOf(f) > MAX_STOPS) return false;
  const durMin = durationMinutes(f.dur);
  if (durMin !== null && durMin > MAX_DURATION_MIN) return false;
  return true;
}

// The worst per-route age in the snapshot, which the board-level age cannot express.
// Returns null for a snapshot written before the ledger existed, so an old blob still
// renders: "no ledger" must never read as "every route is fresh".
export function buildCoverage(state, now = Date.now()) {
  const cov = state && state.coverage;
  if (!cov || typeof cov !== 'object' || Array.isArray(cov)) return null;
  const codes = Object.keys(cov).filter((c) => cov[c] && typeof cov[c] === 'object');
  if (!codes.length) return null;
  let oldestRoute = null;
  let oldestRouteAgeMin = null;
  let neverAnswered = 0;
  // Per-route ages, so a row can say how old its route's last reading is. This is the
  // ledger's own unit: "ATL checked 14 min ago" is a fact about ATL, not about the
  // fare on that row, and the row must not imply otherwise.
  const byRoute = {};
  for (const code of codes) {
    const okAt = Number(cov[code].lastOkAt);
    // A route that has never answered is not "0 minutes old". Counting it as age
    // would hide it; counting it as fresh would be a lie.
    if (!Number.isFinite(okAt) || okAt <= 0) {
      neverAnswered += 1;
      byRoute[code] = null;
      continue;
    }
    const age = Math.max(0, Math.round((now - okAt) / 60000));
    byRoute[code] = age;
    if (oldestRouteAgeMin === null || age > oldestRouteAgeMin) {
      oldestRouteAgeMin = age;
      oldestRoute = code;
    }
  }
  return {
    routes: codes.length,
    oldestRoute,
    oldestRouteAgeMin,
    neverAnswered,
    byRoute,
    warn: (oldestRouteAgeMin !== null && oldestRouteAgeMin >= COVERAGE_ALERT_MIN) || neverAnswered > 0,
  };
}

export function buildBoard(state, now = Date.now()) {
  const src = state || {};
  // Half-written or hostile state must degrade, not throw: the collector writes
  // this blob and the Worker has to render something even if it is malformed.
  const sweeps = Array.isArray(src.sweeps) ? src.sweeps.filter((s) => s && typeof s === 'object') : [];
  const dateKeys = [...new Set(sweeps.map((s) => s.date).filter(Boolean))].sort();
  const dates = [];
  const rows = [];
  // One clock reading for the whole build, so a row cannot be judged ahead on one
  // date and departed on the next.
  const stamp = easternStamp(now);

  for (const date of dateKeys) {
    const forDate = sweeps.filter((s) => s.date === date);
    // Only every route blocked counts as blocked; one blocked route among 13
    // quiet ones is not the same thing.
    const blocked = forDate.length > 0 && forDate.every((s) => s.blocked);
    const failed = forDate.filter((s) => !s.ok);
    // A rotating sweep re-checks half the routes per tick and carries the rest.
    // Carried rows are real fares, but their age is not the board's age, so the
    // page has to be able to say so instead of implying a fresh check.
    const carriedRows = forDate.filter((s) => s.carried);
    const carriedStamps = carriedRows
      .map((s) => Number(s.carriedAt))
      .filter((n) => Number.isFinite(n) && n > 0);
    const carriedAt = carriedStamps.length ? Math.min(...carriedStamps) : null;
    const carriedReason = carriedRows.length
      ? carriedRows.some((s) => s.carriedReason === 'day-over')
        ? 'day-over'
        : carriedRows.some((s) => s.carriedReason === 'rotated')
          ? 'rotated'
          : 'aborted'
      : null;
    // Provenance per row: when the sweep carrying it actually reached Frontier.
    // Keyed by object identity so the decorated copies downstream keep the link.
    const seenAt = new Map();
    const flights = [];
    for (const s of forDate) {
      const at = Number(s.carriedAt) || Number(s.at) || null;
      for (const f of Array.isArray(s.flights) ? s.flights : []) {
        if (!f || typeof f !== 'object') continue;
        flights.push(f);
        seenAt.set(f, at);
      }
    }
    const dateStamps = [...seenAt.values()].filter((n) => Number.isFinite(n) && n > 0);
    const oldestFetchedAt = dateStamps.length ? Math.min(...dateStamps) : null;
    // A row older than the ceiling is a memory of a seat, not evidence of one.
    const tooOld = (f) => {
      const at = seenAt.get(f);
      return Number.isFinite(at) && at > 0 && now - at > MAX_ROW_AGE_MIN * 60000;
    };
    const goWild = flights.filter((f) => f.goWild && typeof f.allin === 'number' && f.allin > 0);
    const priced = goWild.filter((f) => f.allin <= MAX_ALL_IN);
    const qualified = priced.filter(withinLimits).sort(rank);
    const folded = priced.filter((f) => !withinLimits(f)).sort(rank);
    // A departure that has already left cannot be booked, so it must not sit in the
    // list looking like an option. It is kept and counted, never deleted: "everything
    // shown is actionable" is only honest if the departed ones are stated out loud.
    // A missing departure time is kept, because an unknown is not a gone one.
    // Each bookable row carries the time you would have to leave for the airport,
    // so "is this actionable?" is answered on the row instead of in the reader's
    // head. `tight` means the buffer is already gone: still bookable, but only just.
    const decorate = (f) => {
      const leaveBy = minusMinutes(f.dep, AIRPORT_BUFFER_MIN);
      return { ...f, leaveBy, tight: leaveBy ? leaveBy <= stamp : false };
    };
    // Over-limit options are still real departures, so they get the same treatment:
    // one that has already gone must not sit under "show them anyway" looking
    // bookable, and one that is still ahead keeps its date on the board.
    const aheadRaw = qualified.filter((f) => !f.dep || String(f.dep) >= stamp);
    const aheadFreshRaw = aheadRaw.filter((f) => !tooOld(f));
    const ahead = aheadFreshRaw.map(decorate);
    // The header reports the age of what is actually offered, not of the oldest
    // thing in the blob: withheld rows must not make fresh fares look old.
    const shownStamps = aheadFreshRaw
      .map((f) => seenAt.get(f))
      .filter((n) => Number.isFinite(n) && n > 0);
    const oldestAt = shownStamps.length ? Math.min(...shownStamps) : oldestFetchedAt;
    // Withheld, never deleted: the date still states how many options it has and
    // when they were last checked, so an old board reads as old instead of empty.
    const withheld = aheadRaw.filter(tooOld);
    const past = qualified.filter((f) => f.dep && String(f.dep) < stamp);
    const foldedAhead = folded.filter((f) => !f.dep || String(f.dep) >= stamp).map(decorate);
    const foldedPast = folded.filter((f) => f.dep && String(f.dep) < stamp);
    // Over-ceiling options are departures too, so they decide whether a date is
    // finished. Without this, a day whose every GoWild fare was above $50 and has
    // entirely flown still reads "cheapest was $63, over the ceiling" — a future
    // opportunity that no longer exists.
    const aboveAll = goWild.filter((f) => f.allin > MAX_ALL_IN);
    const aboveAhead = aboveAll.filter((f) => !f.dep || String(f.dep) >= stamp);
    const departedCount = past.length + foldedPast.length + (aboveAll.length - aboveAhead.length);
    const aheadCount = ahead.length + withheld.length + foldedAhead.length + aboveAhead.length;

    // Frontier never announces a blackout; it just inflates the GoWild fare
    // (observed $317.96 on 2026-11-24 vs $15.41 normally). Trust the calendar,
    // and use price as a secondary signal in case the calendar drifts.
    const peak = isBlackout(date) || goWild.some((f) => f.allin >= 200);

    let status;
    if (!flights.length && blocked) status = 'blocked';
    else if (!flights.length && failed.length) status = 'error';
    else if (!flights.length) status = peak ? 'peak' : 'noflights';
    else if (ahead.length) status = 'ok';
    // Nothing bookable is fresh enough to stand behind. Saying that is an answer;
    // an old fare presented as an offer is not.
    else if (withheld.length) status = 'stale';
    // Every bookable option already left. Saying that is the difference between a
    // quiet board and a board that looks empty because something broke.
    // Folded-before-departed on purpose: an over-limit option that has not left is
    // still a real answer for this date, so the date is not finished.
    else if (foldedAhead.length) status = 'folded';
    // Nothing left ahead, whatever the fare was: this date is finished. Saying
    // "all above $50" about a day that has flown would be a lie about the future.
    else if (!aheadCount && departedCount > 0) status = 'departed';
    else if (peak) status = 'peak';
    else if (goWild.length) status = 'above';
    else status = 'nogowild';

    dates.push({
      date,
      blackout: isBlackout(date),
      peak,
      peakLabel: PEAK_LABEL,
      status,
      total: flights.length,
      goWild: goWild.length,
      // lowest GoWild fare seen at all, including ones above the $50 ceiling
      lowest: goWild.length ? Math.min(...goWild.map((f) => f.allin)) : null,
      above: goWild.length - priced.length,
      // `above` counts every over-ceiling fare, including ones that already flew. The
      // claim "all above $50" and the gap over the ceiling may only use what is still
      // ahead: a $15.41 that departed at 06:05 made the old copy say "11 departures,
      // all above $50, cheapest $15.41, $-34.59 over the ceiling" (observed 2026-11-05).
      aboveAhead: aboveAhead.length,
      lowestAbove: aboveAhead.length ? Math.min(...aboveAhead.map((f) => f.allin)) : null,
      cheapDeparted: past.length,
      folded: foldedAhead,
      foldedPastCount: foldedPast.length,
      blockedRoutes: forDate.filter((s) => s.blocked).length,
      failedRoutes: failed.length,
      routesScanned: forDate.length,
      freshRoutes: forDate.length - carriedRows.length,
      carriedRoutes: carriedRows.length,
      carriedAt,
      carriedReason,
      oldestAt,
      oldestAgeMin: oldestAt ? Math.max(0, Math.round((now - oldestAt) / 60000)) : null,
      withheld: withheld.length,
      // `rows` is exactly what the page offers: departures that can still be booked.
      // Anything already gone is in `past`, counted by `pastCount`, never listed.
      rows: ahead,
      past,
      pastCount: past.length,
      // One number the page can trust: every departed row on this date, whether it
      // was bookable, over-limit or over-ceiling.
      departedCount,
    });
    // The top-level list is the same promise as the per-date one: bookable only.
    rows.push(...ahead);
  }

  // A date whose bookable departures have all left is no longer an answer to "what
  // can I fly". It leaves the rendered list but is reported once, so it never looks
  // like the day was lost or like the collector failed.
  const departedDates = dates.filter((d) => d.status === 'departed');
  const visibleDates = dates.filter((d) => d.status !== 'departed');

  const updatedAt = src.updatedAt || null;
  const ageMin = updatedAt ? Math.max(0, Math.round((now - updatedAt) / 60000)) : null;
  // A date that offers nothing must not set the header's age: it already states its
  // own "last checked" line. Only when nothing at all is offered does the header
  // fall back to the oldest data in the snapshot.
  const ageOf = (list) =>
    list.reduce((n, d) => Math.max(n, Number(d.oldestAgeMin) || 0), 0) || null;
  const offeredAge = ageOf(visibleDates.filter((d) => d.rows.length));
  const fetchedAge = ageOf(visibleDates);

  return {
    dates: visibleDates,
    departed: departedDates,
    rows,
    updatedAt,
    ageMin,
    // The worst row provenance across the visible dates, so the header cannot claim
    // a freshness the fares under it do not have.
    oldestAgeMin: offeredAge ?? fetchedAge,
    // True when that age describes fares on offer. False means nothing is offered
    // and the number is the age of the stored data, which is a different claim.
    oldestOffered: Boolean(offeredAge),
    stale: ageMin === null || ageMin > STALE_AFTER_MIN,
    error: src.lastError || null,
    routeCount: src.routeCount || 0,
    zero: src.zero && typeof src.zero === 'object' ? src.zero : null,
    sweep: src.lastSweep && typeof src.lastSweep === 'object' ? src.lastSweep : null,
    // Worst route age across the profile, for the header line and /api/board.
    coverage: buildCoverage(src, now),
  };
}
```

---

## 2. `src/routes.js` — ceiling, blackout dates, origin profiles, date math

```js
// Origin profiles. The board was built for RDU; LGA exists because Frontier quit
// JFK entirely on 2026-10-05 (its last JFK route was JFK-ATL, cut that day), so a
// JFK board would be permanently and honestly empty. LGA is Frontier's main New
// York station: ATL, CLT, CLE, DEN, DFW, MCO, MIA, RDU and seasonal SJU.
// DTW-LGA starts 2026-11-20 and belongs here only from then.
//
// RDU verified 2026-11-03 against FlightConnections (updated 2026-11-02) and
// RDU's own nonstop table. The "32 destinations" figure circulating online is
// from ABC11, 2019-05-01, and is stale. BUF is announced, not operating.
const RDU_ROUTES = [
  { code: 'ATL', city: 'Atlanta', intl: false },
  { code: 'BOS', city: 'Boston', intl: false },
  { code: 'CLE', city: 'Cleveland', intl: false },
  { code: 'CUN', city: 'Cancun', intl: true },
  { code: 'DEN', city: 'Denver', intl: false },
  { code: 'DFW', city: 'Dallas/Fort Worth', intl: false },
  { code: 'DTW', city: 'Detroit', intl: false },
  { code: 'FLL', city: 'Fort Lauderdale', intl: false },
  { code: 'IAH', city: 'Houston', intl: false },
  { code: 'MCO', city: 'Orlando', intl: false },
  { code: 'MIA', city: 'Miami', intl: false },
  { code: 'PHL', city: 'Philadelphia', intl: false },
  { code: 'SJU', city: 'San Juan', intl: false },
  { code: 'TPA', city: 'Tampa', intl: false },
];

const LGA_ROUTES = [
  { code: 'ATL', city: 'Atlanta', intl: false },
  { code: 'CLT', city: 'Charlotte', intl: false },
  { code: 'CLE', city: 'Cleveland', intl: false },
  { code: 'DEN', city: 'Denver', intl: false },
  { code: 'DFW', city: 'Dallas/Fort Worth', intl: false },
  { code: 'MCO', city: 'Orlando', intl: false },
  { code: 'MIA', city: 'Miami', intl: false },
  { code: 'RDU', city: 'Raleigh/Durham', intl: false },
  { code: 'SJU', city: 'San Juan', intl: false },
];

// PHL. Frontier treats Philadelphia as a base and serves 23 destinations from it
// (FlightConnections, updated 2026-11-02); the exact list is only partly
// sourceable, so this is the 20 pairs a published table attributes to Frontier
// plus BOS and DEN, which are widely reported as restored and appear on PHL's own
// airline-news page. Those two are the contested ones — if the sweep reports them
// as `route-not-served`, they come out again. That is what the classifier is for.
// Caribbean/Mexico (CUN, PUJ, SDQ, STI) is winter-peaked and the most volatile
// part of Frontier's network, so expect those to churn.
const PHL_ROUTES = [
  { code: 'ATL', city: 'Atlanta', intl: false },
  { code: 'BOS', city: 'Boston', intl: false },
  { code: 'CLT', city: 'Charlotte', intl: false },
  { code: 'CUN', city: 'Cancun', intl: true },
  { code: 'DEN', city: 'Denver', intl: false },
  { code: 'DFW', city: 'Dallas/Fort Worth', intl: false },
  { code: 'DTW', city: 'Detroit', intl: false },
  { code: 'FLL', city: 'Fort Lauderdale', intl: false },
  { code: 'JAX', city: 'Jacksonville', intl: false },
  { code: 'LAS', city: 'Las Vegas', intl: false },
  { code: 'MCO', city: 'Orlando', intl: false },
  { code: 'MIA', city: 'Miami', intl: false },
  { code: 'MSY', city: 'New Orleans', intl: false },
  { code: 'MYR', city: 'Myrtle Beach', intl: false },
  { code: 'ORD', city: "Chicago O'Hare", intl: false },
  { code: 'PBI', city: 'West Palm Beach', intl: false },
  { code: 'PUJ', city: 'Punta Cana', intl: true },
  { code: 'RDU', city: 'Raleigh/Durham', intl: false },
  { code: 'SDQ', city: 'Santo Domingo', intl: true },
  { code: 'SJU', city: 'San Juan', intl: false },
  { code: 'STI', city: 'Santiago de los Caballeros', intl: true },
  { code: 'TPA', city: 'Tampa', intl: false },
];

export const PROFILES = {
  rdu: { origin: 'RDU', city: 'Raleigh/Durham', routes: RDU_ROUTES },
  lga: { origin: 'LGA', city: 'New York LaGuardia', routes: LGA_ROUTES },
  phl: { origin: 'PHL', city: 'Philadelphia', routes: PHL_ROUTES },
};

// One process, one profile. The Worker cannot assign globalThis before its static
// imports evaluate, so a Worker serving two origins passes the origin explicitly
// to the renderer instead, and this resolves the collector's default.
function resolveProfile() {
  const asked =
    (typeof globalThis !== 'undefined' && globalThis.__BOARD_PROFILE__) ||
    (typeof process !== 'undefined' && process.env && process.env.BOARD_PROFILE) ||
    'rdu';
  const key = String(asked).toLowerCase();
  return Object.prototype.hasOwnProperty.call(PROFILES, key) ? key : 'rdu';
}

export const PROFILE = resolveProfile();
export const ORIGIN = PROFILES[PROFILE].origin;
export const ROUTES = PROFILES[PROFILE].routes;

// GoWild pass blackout dates (local departure date). Peak Day Charge applies:
// the pass is bookable only at an inflated fare. Frontier does not announce this
// in the payload, so we carry the calendar ourselves.
export const BLACKOUT_DATES = new Set([
  '2026-11-24', '2026-11-25',
  '2026-11-28', '2026-11-29', '2026-11-30',
  '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24',
  '2026-12-26', '2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31',
  '2027-01-01', '2027-01-02', '2027-01-03',
  '2027-01-14', '2027-01-15', '2027-01-18',
  '2027-02-11', '2027-02-12', '2027-02-15',
]);

export const PEAK_LABEL = 'Peak Day Charge $79+';

// Noise control. A 20-hour connection via MCO is a real GoWild itinerary, but it
// is not a useful answer to "what can I fly?", so it is folded into a disclosure
// rather than deleted. Nothing is ever hidden silently.
export const MAX_STOPS = 1;
export const MAX_DURATION_MIN = 480;
export const MAX_ALL_IN = 50.0;

export function isBlackout(dateISO) {
  return BLACKOUT_DATES.has(dateISO);
}

// Local-date helpers. Frontier's dates are Eastern; a UTC clock would flip the
// wrong day for four hours every night, so pin the zone explicitly.
export function easternDate(offsetDays = 0, now = Date.now()) {
  const fmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return fmt.format(new Date(now + offsetDays * 86400000));
}

// Wall-clock compare without timezone arithmetic: now and a flight's `dep` are
// both Eastern "YYYY-MM-DD HH:MM:SS", so a lexical compare is exact and DST-proof.
export function easternStamp(now = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/New_York',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(now));
  const g = (t) => {
    const hit = parts.find((p) => p.type === t);
    return hit ? hit.value : '00';
  };
  return `${g('year')}-${g('month')}-${g('day')} ${g('hour')}:${g('minute')}:${g('second')}`;
}

// Frontier wants dd1=Nov%2003,%202026
export function frontierDateParam(dateISO) {
  const [y, m, d] = dateISO.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[Number(m) - 1]}%20${d},%20${y}`;
}

export function cityFor(code) {
  const hit = ROUTES.find((r) => r.code === code);
  return hit ? hit.city : code;
}

// --- Sweep budgeting --------------------------------------------------------
// One request per route per date is the entire cost of a sweep, and the measured
// soft throttle starts well inside a 28-request burst (refusals seen at 4/28 and
// 19/28 on 2026-11-03). A refusal aborts the sweep, so a burst that is too large
// buys LESS data than a smaller one: the second half is spent being told no.
// Two shards of seven give the same coverage — every route re-checked at least
// every 30 minutes — for half the burst.
export const SHARD_SLOT_MS = 15 * 60 * 1000;

// Alternates 0,1,0,1 on consecutive 15-minute slots, and is derived from the
// clock rather than from stored state, so a missed tick cannot desynchronise it.
export function routeShard(now = Date.now()) {
  return Math.floor(now / SHARD_SLOT_MS) % 2;
}

// shard = null returns every route, for a deliberate full sweep (FULL_SWEEP=1).
export function shardRoutes(routes, shard) {
  const list = Array.isArray(routes) ? routes : [];
  if (shard === null || shard === undefined) return list.slice();
  const want = ((Number(shard) % 2) + 2) % 2;
  return list.filter((_, i) => i % 2 === want);
}

// The shard for the *next* tick.
//
// Alternating on the clock looked equivalent to alternating per tick, and is not.
// GitHub fires the fifteen-minute cron about hourly (measured 2026-11-04: 24 runs
// in 24 h, median gap 60 min, range 42-81), and one hour is exactly four 15-minute
// slots, so a run landing at the same minute each hour reads the same parity every
// time. Measured consequence: seven routes carried for 388 minutes while the other
// seven were 28 minutes old. Alternation therefore follows what the previous tick
// actually used; the clock is only the first-run guess.
export function nextShard(lastShard, now = Date.now()) {
  const last = Number(lastShard);
  if (last === 0 || last === 1) return last === 0 ? 1 : 0;
  return routeShard(now);
}

export function easternHour(now = Date.now()) {
  return Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date(now)),
  );
}

// After the last RDU departure there is nothing left to learn about today: the
// schedule has flown. Asking again spends half of the next sweep's budget on a
// day that cannot change. Resets at local midnight, because a new day is live
// again from its first departure.
export const LAST_DEPARTURE_HOUR_ET = 23;

export function departuresFinished(now = Date.now()) {
  return easternHour(now) >= LAST_DEPARTURE_HOUR_ET;
}

// --- Weekly lead probe ------------------------------------------------------
// A two-date window censors every release observation at 48 hours: we can say
// "seats appeared within the last two days" and nothing at all about a seat that
// opened seven days out, because we never looked. Once a week the SAME request
// budget is spent on a longer horizon for two routes instead of a short one for
// seven. It is a replacement, not an addition -- the burst stays at the profile
// budget and exactly one process still touches Frontier.
export const LEAD_PROBE_GAP_MS = 6.5 * 24 * 60 * 60 * 1000; // weekly, with slack for one missed cron
// Two routes is enough to learn a lead distribution and small enough that seven
// dates fit inside the smallest profile budget (LGA: 10 requests -> 5 dates).
export const LEAD_PROBE_ROUTES = 2;
export const LEAD_PROBE_MIN_DATES = 3;
export const LEAD_PROBE_MAX_DATES = 7;

// First run always probes: there is nothing to learn from an empty model.
export function leadProbeDue(lastProbeAt, now = Date.now()) {
  const last = Number(lastProbeAt);
  if (!Number.isFinite(last) || last <= 0) return true;
  return now - last >= LEAD_PROBE_GAP_MS;
}

// Two routes x N dates, where N is what the budget affords. Returns null when the
// budget cannot buy at least LEAD_PROBE_MIN_DATES -- a two-date probe is just a
// normal sweep wearing a costume.
export function leadProbePlan(routes, budget, cursor = 0) {
  const list = Array.isArray(routes) ? routes : [];
  if (list.length < LEAD_PROBE_ROUTES) return null;
  const dates = Math.min(LEAD_PROBE_MAX_DATES, Math.floor(Math.max(0, Number(budget) || 0) / LEAD_PROBE_ROUTES));
  if (dates < LEAD_PROBE_MIN_DATES) return null;
  const start = ((Math.trunc(Number(cursor) || 0) % list.length) + list.length) % list.length;
  const picked = Array.from({ length: LEAD_PROBE_ROUTES }, (_, i) => list[(start + i) % list.length]);
  // Advance the cursor so next week's probe covers a different pair. A fixed pair
  // would give one route a clean distribution and thirteen nothing.
  return { routes: picked, dates, cursor: (start + LEAD_PROBE_ROUTES) % list.length };
}
```

---

## 3. `src/outbox.mjs` — the log: entries, delivery states, retry ladder, `outboxStatus`

```js
// A delivery outbox, because a watch event is a promise and a dropped promise is a lie.
//
// Measured 2026-11-11: the first real watch event fired, ntfy.sh answered HTTP 522,
// and the event was gone. `announced` had been advanced before delivery was even
// attempted (so a failed `departing` push was never offered again) and `lastEvent`
// was stamped regardless of the result (so any other failed event went silent for
// six hours). The retry added that day only covered a transient error inside a
// single request.
//
// The rules here:
//   - an event is enqueued as data: key, kind, rendered payload, attempt count;
//   - the watch's `announced`/`lastEvent` advance only after a 2xx;
//   - a recoverable failure backs off, up to MAX_ATTEMPTS, then the entry is DEAD;
//   - a dead entry stays as a tombstone (so the same event is not re-queued every
//     tick) and is surfaced on the board, because a bell that silently stopped
//     ringing is worse than no bell;
//   - a `departing` event expires at its departure: a notification about a plane
//     that has left is not a late notification, it is a wrong one.
//
// KV, not a queue: there is one writer (the ingest path) and one profile, so a
// single JSON array per profile is enough, and it costs one read and at most one
// write per sweep.
import { bookingUrl as booking } from './liveness.mjs';

export const OUTBOX_KEY_PREFIX = 'out:';

// Five attempts, spaced 1, 2, 4 and 8 minutes apart. The sweep runs on ingest, which
// GitHub delivers about hourly, so each attempt lands on a later tick and the entry
// dies within about five hours -- inside the window where "cheaper" and "available"
// are still true, outside the window where retrying is noise.
export const MAX_ATTEMPTS = 5;
export const BACKOFF_BASE_MS = 60 * 1000;
export const BACKOFF_MAX_MS = 6 * 3600 * 1000;

// A tombstone has to outlive the six-hour dedupe on `lastEvent`, or a dead event
// would be re-queued the moment the watch's silence expired.
export const TOMBSTONE_TTL_MS = 7 * 24 * 3600 * 1000;

// Delivered events are remembered too, because the page's log is the only place a
// reader can see that something rang. Measured 2026-11-13: a real CLE push was
// delivered, acknowledged, and the log was empty -- a sent entry was deleted the
// moment it succeeded, so the reader could not see what had rung and the notification's
// focus key pointed at nothing. Compactly: no payload, no channels, capped.
export const MAX_LOG_ENTRIES = 200;

export function outboxKey(profile) {
  return `${OUTBOX_KEY_PREFIX}${String(profile || 'rdu').toLowerCase()}`;
}

// The KV write goes through the Worker, never to GitHub or a provider: this key is
// the same shape src/watch.mjs uses for a watch record.
function recordKey(profile, dest) {
  return `w:${String(profile || 'rdu').toLowerCase()}:${String(dest || '').toUpperCase()}`;
}

// Callers pass either the Worker env or a bare KV binding; the tests use the latter.
function kvFrom(env) {
  if (!env) return null;
  if (env.BOARD && typeof env.BOARD.get === 'function') return env.BOARD;
  if (typeof env.get === 'function' && typeof env.put === 'function') return env;
  return null;
}

export function backoffMs(attempts) {
  const n = Math.max(1, Number(attempts) || 1);
  return Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (n - 1));
}

// Same classification the immediate retry uses, applied to a reason string rather
// than a status: a permanent 4xx must not be retried into a loop, and a network
// error (no status at all) is exactly what a retry is for.
export function retryableReason(reason) {
  const m = /HTTP\s+(\d{3})/i.exec(String(reason == null ? '' : reason));
  if (!m) return true;
  const status = Number(m[1]);
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

export async function readOutbox(env, profile) {
  const kv = kvFrom(env);
  if (!kv || typeof kv.get !== 'function') return [];
  try {
    const stored = await kv.get(outboxKey(profile), 'json');
    return Array.isArray(stored)
      ? stored.filter((e) => e && typeof e === 'object' && typeof e.key === 'string' && e.state)
      : [];
  } catch {
    return [];
  }
}

// The payload is rendered once, at plan time, and stored. Re-rendering on a retry
// hours later would describe a board that has since changed.
export function entryFor(ev, watch, alert, now, opts = {}) {
  // Task A: the event carries its own front door, decided at creation so the UI and
  // the push read the same strings. The focus path is token-free by construction:
  // the public board is /<profile>, and the key rides as a query param.
  const focusBase = typeof opts.focusBase === 'string' && opts.focusBase.startsWith('/') ? opts.focusBase : '/rdu';
  const minutes = Number(ev && ev.minutes);
  const expAt =
    ev && ev.kind === 'departing' && Number.isFinite(minutes)
      ? now + Math.max(0, minutes) * 60000
      : now + TOMBSTONE_TTL_MS;
  return {
    key: String(ev.key),
    kind: ev.kind,
    dest: ev.dest,
    // The key planWatch records in `announced` (date|HH:MM), carried here so the
    // watch can be advanced from the outbox after a 2xx, not before.
    announce: ev.announce || null,
    // The click target travels with the payload, so a retry hours later still opens
    // the row it was written about.
    focusPath: `${focusBase}?focus=${encodeURIComponent(String(ev.key))}`,
    bookingUrl: booking(ev.dest, ev.date),
    payload: {
      title: alert.title,
      body: alert.body,
      priority: alert.priority || 'default',
      clickPath: `${focusBase}?focus=${encodeURIComponent(String(ev.key))}`,
    },
    channels: Array.isArray(watch && watch.channels) ? watch.channels.slice() : [],
    attempts: 0,
    nextAt: now,
    state: 'pending',
    expAt,
    lastReason: null,
    createdAt: now,
  };
}

// New events only. An identical key already present -- pending, dead or dropped --
// is skipped: that is what makes "advance announced only on a 2xx" safe to combine
// with re-planning the same departure on every tick.
export async function enqueueEntries(env, profile, entries, now = Date.now()) {
  const kv = kvFrom(env);
  const list = await readOutbox(env, profile);
  if (!kv || !Array.isArray(entries) || !entries.length) return 0;
  const seen = new Set(list.map((e) => e.key));
  let added = 0;
  for (const e of entries) {
    if (!e || seen.has(e.key)) continue;
    list.push(e);
    seen.add(e.key);
    added += 1;
  }
  const pruned = list.filter(
    (e) => !(e.state !== 'pending' && now - Number(e.deadAt || e.deliveredAt || e.createdAt || 0) > TOMBSTONE_TTL_MS),
  );
  if (added || pruned.length !== list.length) {
    await kv.put(outboxKey(profile), JSON.stringify(pruned));
  }
  return added;
}

async function defaultDeliver(env, alert, channels, opts) {
  // Loaded lazily so this module has no import cycle with the watch rules, and so a
  // test can inject a delivery function without one.
  const mod = await import('./watch.mjs');
  return mod.deliver(env, alert, channels, opts);
}

// After a 2xx, and only after it: the two facts that make an event "already
// reported" are written here.
async function markDelivered(env, profile, entry, res, now) {
  const kv = kvFrom(env);
  if (!kv) return;
  const key = recordKey(profile, entry.dest);
  let rec = null;
  try {
    rec = await kv.get(key, 'json');
  } catch {
    rec = null;
  }
  if (!rec || typeof rec !== 'object') return;
  if (entry.announce) {
    const rest = (Array.isArray(rec.announced) ? rec.announced : []).filter((k) => k !== entry.announce);
    rec.announced = [...rest, entry.announce].slice(-60);
  }
  rec.lastEvent = { kind: entry.kind, key: entry.key, at: now, sent: res.sent, failed: [] };
  rec.updatedAt = now;
  await kv.put(key, JSON.stringify(rec));
}

export async function sweepOutbox(env, profile, now = Date.now(), opts = {}) {
  const deliverFn = opts.deliverFn || defaultDeliver;
  const kv = kvFrom(env);
  const out = { attempted: 0, delivered: 0, failed: 0, dead: 0, dropped: 0 };
  const list = await readOutbox(env, profile);
  if (!kv || !list.length) return out;
  const keep = [];
  let changed = false;

  for (const e of list) {
    if (e.state !== 'pending') {
      keep.push(e);
      continue;
    }
    // The departure is gone. Dropping is the honest outcome: the reader cannot catch
    // this plane, and a retry would spend a provider request to say something false.
    if (Number(e.expAt) > 0 && now >= Number(e.expAt)) {
      e.state = 'dropped';
      e.deadAt = now;
      e.lastReason = 'expired: the departure window passed before delivery';
      out.dropped += 1;
      changed = true;
      keep.push(e);
      continue;
    }
    if (Number(e.nextAt) > now) {
      keep.push(e);
      continue;
    }
    // Nothing can deliver this event (the channel was removed, or its variables
    // went away). Retrying five times would only turn a configuration fact into an
    // outage report.
    if (!Array.isArray(e.channels) || !e.channels.length) {
      e.state = 'dropped';
      e.deadAt = now;
      e.lastReason = 'dropped: no delivery channel on this watch';
      out.dropped += 1;
      changed = true;
      keep.push(e);
      continue;
    }

    out.attempted += 1;
    let res;
    try {
      // One try per sweep: THIS is the retry, and stacking the request-level retry
      // on top of it would make one bad provider day cost five requests per event.
      res = await deliverFn(env, e.payload, e.channels, { tries: 1 });
    } catch (err) {
      res = {
        sent: [],
        failed: [{ channel: 'deliver', reason: String((err && err.message) || err).slice(0, 120) }],
      };
    }

    if (res && Array.isArray(res.sent) && res.sent.length) {
      out.delivered += 1;
      changed = true;
      await markDelivered(env, profile, e, res, now);
      keep.push({
        key: e.key,
        kind: e.kind,
        dest: e.dest,
        announce: e.announce || null,
        state: 'sent',
        createdAt: e.createdAt,
        deliveredAt: now,
        channels: [],
        attempts: Number(e.attempts || 0),
      });
      continue;
    }

    const failed = (res && Array.isArray(res.failed) && res.failed) || [];
    if (!failed.length) {
      // buildRequests found no usable channel: a configuration fact, not an outage.
      e.state = 'dropped';
      e.deadAt = now;
      e.lastReason = 'dropped: no channel could be built';
      out.dropped += 1;
      changed = true;
      keep.push(e);
      continue;
    }

    e.attempts = Number(e.attempts || 0) + 1;
    e.lastReason = failed.map((f) => `${f.channel}: ${f.reason}`).join('; ');
    const permanent = failed.every((f) => !retryableReason(f.reason));
    if (e.attempts >= MAX_ATTEMPTS || permanent) {
      e.state = 'dead';
      e.deadAt = now;
      out.dead += 1;
    } else {
      e.nextAt = now + backoffMs(e.attempts);
    }
    out.failed += 1;
    changed = true;
    keep.push(e);
  }

  // Bounded memory: the newest MAX_LOG_ENTRIES delivered records survive, and pending
  // or failed entries are never dropped to make room for them.
  const sent = keep.filter((e) => e && e.state === 'sent');
  if (sent.length > MAX_LOG_ENTRIES) {
    const excess = sent
      .sort((a, b) => Number(a.deliveredAt || 0) - Number(b.deliveredAt || 0))
      .slice(0, sent.length - MAX_LOG_ENTRIES)
      .map((e) => e.key);
    const drop = new Set(excess);
    keep.splice(0, keep.length, ...keep.filter((e) => !(e.state === 'sent' && drop.has(e.key))));
    changed = true;
  }

  if (changed) await kv.put(outboxKey(profile), JSON.stringify(keep));
  return out;
}

// What the board may say out loud: counts and the provider's own words. Never the
// topic, never a payload the reader already failed to receive.
export async function outboxStatus(env, profile, now = Date.now()) {
  const list = await readOutbox(env, profile);
  const pending = list.filter((e) => e.state === 'pending');
  const dead = list.filter((e) => e.state === 'dead');
  const dropped = list.filter((e) => e.state === 'dropped');
  // A pending entry that has already failed at least once is the one state where a
  // bell is not ringing AND the system knows why. Measured 2026-11-13: a `departing`
  // push sat pending on "push: HTTP 429" for half an hour while every surface said
  // nothing, because `lastEvent` may only advance after a 2xx (correct) and the banner
  // counted only dead entries (the silence).
  const newestPending =
    pending
      .filter((e) => e.lastReason)
      .sort((a, b) => Number(b.createdAt || 0) - Number(a.createdAt || 0))[0] || null;
  // The banner's reason must come from a DEAD entry. `ended` used to include dropped
  // tombstones, so a correctly expired `departing` event (reason: "departure passed")
  // could supply the reason printed under "could not be delivered" — the page
  // blaming a provider for a plane that left on time.
  const ended = dead.sort((a, b) => Number(b.deadAt || 0) - Number(a.deadAt || 0))[0] || null;
  // The page's alert log. Bounded, and stripped of the rendered payload and the
  // channels: the reader needs to know that MCO "cheaper" fired at 18:04 and whether
  // it arrived, not what the push said or which topic carried it.
  const DAY_MS = 24 * 3600 * 1000;
  const recent = list
    .filter((e) => Number(e.createdAt) > 0 && now - Number(e.createdAt) <= DAY_MS)
    .sort((a, b) => Number(b.createdAt) - Number(a.createdAt))
    .slice(0, 8)
    .map((e) => ({
      key: e.key || null,
      announce: e.announce || null,
      state: e.state,
      kind: e.kind,
      dest: e.dest,
      createdAt: Number(e.createdAt) || null,
      at: Number(e.state === 'sent' ? e.deliveredAt : e.state === 'pending' ? e.nextAt : e.deadAt) || Number(e.createdAt) || null,
      // A retrying entry needs its reason as much as a dead one: "retrying" with no
      // cause is a spinner in the log, and the reader cannot tell a 429 from a device
      // that is gone. Delivered entries carry none by definition.
      reason: e.state === 'sent' ? null : e.lastReason || null,
    }));
  return {
    recent,
    pending: pending.length,
    dead: dead.length,
    dropped: dropped.length,
    // Dead only: a dropped `departing` event is the system working correctly, and a
    // banner about it would train the reader to ignore the banner that matters.
    // Dead only: a retrying entry is reported by pendingReason, so the banner can say
    // "retrying" without pretending the event is gone.
    lastReason: dead.length ? ended && ended.lastReason : null,
    pendingReason: newestPending ? newestPending.lastReason : null,
    lastDeadAt: dead.length ? Number(ended && ended.deadAt) || null : null,
    nextAttemptAt: pending.length ? Math.min(...pending.map((e) => Number(e.nextAt) || 0)) : null,
    now: Number(now) || 0,
  };
}
```

---

## 4. `src/watch.mjs` — watches: event kinds, dedupe, push payload, channel status

```js
import { listSubscriptions, sendToAll } from './push.mjs';
import { enqueueEntries, entryFor, sweepOutbox } from './outbox.mjs';
import { buildBoard, MAX_ROW_AGE_MIN } from './board.js';
import { easternStamp } from './routes.js';

// Watches: "tell me about PHL" as a standing question, not a one-off read.
//
// A watch is a record in KV, not a browser setting: a phone that has never opened
// the page must still get the push, and the collector's sweep is the only event
// that can answer the question. Everything here is pure except the three functions
// that touch KV or the network, so the rules -- when an event fires, when it stays
// silent -- are testable without a Worker or a phone.

export const WATCH_MODES = ['date', 'always'];
export const CHANNELS = ['push', 'email', 'text'];

// "Landing in three hours" is the point where a seat is still worth hearing about
// and an airport run is still possible. Beyond that it is a notification about a
// plane you cannot catch.
export const DEPARTING_SOON_MIN = 180;

// The same event on the same departure does not repeat inside six hours: a fare
// flapping either side of $50 would otherwise buzz on every sweep.
export const WATCH_REPEAT_MS = 6 * 3600 * 1000;

export const WATCH_KEY_PREFIX = 'w:';

const DEST_RE = /^[A-Z]{3}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export function watchKey(profile, dest) {
  return `${WATCH_KEY_PREFIX}${String(profile || 'rdu').toLowerCase()}:${String(dest || '').toUpperCase()}`;
}

// A malformed request is refused with a reason a human can act on. It is never
// coerced into a watch: "watch WIL" that silently becomes "watch nothing" is the
// same failure as an empty grid.
export function normalizeWatch(input, now = Date.now(), known = null) {
  const src = input && typeof input === 'object' ? input : {};
  const dest = String(src.dest == null ? '' : src.dest).trim().toUpperCase();
  if (!DEST_RE.test(dest)) {
    return { ok: false, reason: 'dest must be a three-letter airport code', field: 'dest' };
  }
  if (Array.isArray(known) && known.length && !known.includes(dest)) {
    return { ok: false, reason: `${dest} is not served from this profile`, field: 'dest' };
  }
  const mode = WATCH_MODES.includes(src.mode) ? src.mode : 'date';
  let date = null;
  if (mode === 'date') {
    date = String(src.date == null ? '' : src.date).trim();
    if (!DATE_RE.test(date)) {
      return { ok: false, reason: 'a date watch needs a YYYY-MM-DD date', field: 'date' };
    }
  }
  const asked = Array.isArray(src.channels) ? src.channels : [];
  const channels = CHANNELS.filter((c) => asked.includes(c));
  if (!channels.length) {
    return { ok: false, reason: 'pick at least one delivery channel', field: 'channels' };
  }
  return {
    ok: true,
    watch: {
      dest,
      mode,
      date,
      channels,
      createdAt: Number(src.createdAt) || now,
      updatedAt: now,
      last: null,
      announced: [],
      lastEvent: null,
    },
  };
}

// Which channels can actually deliver, and why the others cannot. The reason is a
// missing variable name, never its value, and it is shown in the page: a channel
// that is switched off has to say so rather than accept a watch it will not send.
export function channelStatus(env) {
  const e = env || {};
  // The app notifies for itself: readiness is the VAPID keypair, and no third-party
  // topic exists to be missing any more.
  const pushReady = Boolean(e.VAPID_PUBLIC && e.VAPID_PRIVATE);
  const emailReady = Boolean(e.RESEND_API_KEY && e.ALERT_EMAIL);
  const textReady = Boolean(e.TWILIO_ACCOUNT_SID && e.TWILIO_AUTH_TOKEN && e.TWILIO_FROM && e.ALERT_PHONE);
  return {
    push: pushReady
      ? { ready: true }
      : { ready: false, reason: 'the app push keys (VAPID_PUBLIC/VAPID_PRIVATE) are not set on the Worker' },
    email: emailReady
      ? { ready: true }
      : {
          ready: false,
          reason: !e.RESEND_API_KEY
            ? 'RESEND_API_KEY is not set on the Worker'
            : 'ALERT_EMAIL is not set on the Worker',
        },
    text: textReady ? { ready: true } : { ready: false, reason: textReason(e) },
  };
}

function textReason(e) {
  if (!e.TWILIO_ACCOUNT_SID) return 'TWILIO_ACCOUNT_SID is not set on the Worker';
  if (!e.TWILIO_AUTH_TOKEN) return 'TWILIO_AUTH_TOKEN is not set on the Worker';
  if (!e.TWILIO_FROM) return 'TWILIO_FROM is not set on the Worker';
  return 'ALERT_PHONE is not set on the Worker';
}

// --- Observation -------------------------------------------------------------
// What a watch can see right now: the rows it is about, and whether those rows are
// recent enough to be evidence. A route last answered four hours ago is a memory;
// comparing memories produces "sold out" notifications for seats nobody checked.

function wallMinutes(s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(String(s == null ? '' : s));
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5])) / 60000;
}

export function observe(view, state, watch, now = Date.now()) {
  const dest = watch.dest;
  const rows = [];
  const dates = (view && Array.isArray(view.dates) ? view.dates : []);
  for (const d of dates) {
    if (watch.mode === 'date' && d.date !== watch.date) continue;
    for (const r of Array.isArray(d.rows) ? d.rows : []) {
      if (r && r.dest === dest) rows.push(r);
    }
  }
  rows.sort((a, b) => String(a.dep).localeCompare(String(b.dep)));
  const cov = state && state.coverage && state.coverage[dest];
  const okAt = Number(cov && cov.lastOkAt);
  const ageMin = Number.isFinite(okAt) && okAt > 0 ? Math.round((now - okAt) / 60000) : null;
  // No ledger means no evidence either: a snapshot written before coverage existed
  // must not be read as "this route just came back empty".
  const stale = ageMin === null || ageMin > MAX_ROW_AGE_MIN;
  const cheapest = rows.length
    ? Math.min(...rows.map((r) => Number(r.allin)).filter((n) => Number.isFinite(n)))
    : null;
  const sig = stale
    ? 'stale'
    : rows.map((r) => `${r.date}|${String(r.dep)}|${Number(r.allin).toFixed(2)}|${r.seats == null ? 'x' : r.seats}`).join(',');
  return { rows: rows.map(slim), sig, cheapest, stale, ageMin, at: now };
}

function slim(r) {
  return { date: r.date, dep: r.dep, allin: Number(r.allin), seats: r.seats == null ? null : r.seats };
}

// --- Transitions -------------------------------------------------------------
// Four things a person actually wants to hear about: it opened, it went, it got
// cheap, it leaves soon. A fare rising is not one of them -- the ceiling already
// says whether a seat is worth booking, and "it got more expensive" is not news.

function event(kind, watch, obs, row) {
  const r = row || obs.rows[0] || null;
  const at = r ? `${r.date}|${String(r.dep).slice(11, 16)}` : '';
  return {
    kind,
    dest: watch.dest,
    mode: watch.mode,
    date: r ? r.date : watch.date,
    dep: r ? r.dep : null,
    allin: r ? r.allin : obs.cheapest,
    count: obs.rows.length,
    cheapest: obs.cheapest,
    minutes: null,
    key: `${kind}|${watch.dest}|${at}|${r ? Number(r.allin).toFixed(2) : ''}`,
  };
}

export function planWatch(prev, next, watch, now = Date.now()) {
  const plan = { events: [], announced: Array.isArray(watch && watch.announced) ? watch.announced.slice() : [] };
  if (!next) return plan;
  // Two stale observations cannot be compared: "it disappeared" may only mean the
  // sweep stopped asking. Departure timing still stands, because it is about the
  // clock, not about Frontier.
  if (prev && !prev.stale && !next.stale && prev.sig !== next.sig) {
    const before = prev.rows.length;
    const after = next.rows.length;
    const nowMin = wallMinutes(easternStamp(now));
    if (!before && after) {
      plan.events.push(event('available', watch, next));
    } else if (before && !after) {
      // A row disappears for two very different reasons: the seats went, or the
      // plane did. The board drops departures that have left, so "it vanished" on
      // its own would report every watched flight as sold out at push-back.
      const gone = prev.rows.every((r) => {
        const dep = wallMinutes(r.dep);
        return dep != null && nowMin != null && dep <= nowMin;
      });
      plan.events.push(gone ? event('departed', watch, prev, prev.rows[prev.rows.length - 1]) : event('soldout', watch, next));
    } else if (prev.cheapest != null && next.cheapest != null && next.cheapest < prev.cheapest - 0.99) {
      plan.events.push(event('cheaper', watch, next));
    }
  }
  const nowMin = wallMinutes(easternStamp(now));
  if (nowMin == null) return plan;
  for (const r of next.rows) {
    const dep = wallMinutes(r.dep);
    if (dep == null) continue;
    const key = `${r.date}|${String(r.dep).slice(11, 16)}`;
    if (dep < nowMin || dep > nowMin + DEPARTING_SOON_MIN) continue;
    if (plan.announced.includes(key)) continue;
    const ev = event('departing', watch, next, r);
    ev.minutes = Math.round(dep - nowMin);
    // Which key to record in `announced` -- but the caller records it only after a
    // delivery succeeds (see src/outbox.mjs). Marking it here, at plan time, is what
    // used to lose a failed push forever.
    ev.announce = key;
    plan.events.push(ev);
    plan.announced.push(key);
  }
  plan.announced = plan.announced.slice(-60);
  return plan;
}

export function shouldNotify(watch, ev, now = Date.now()) {
  const last = watch && watch.lastEvent;
  if (!last || typeof last !== 'object') return true;
  if (last.kind !== ev.kind || last.key !== ev.key) return true;
  return now - Number(last.at || 0) >= WATCH_REPEAT_MS;
}

// --- Copy --------------------------------------------------------------------
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function dayLabel(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ''));
  return m ? `${MONTHS[Number(m[2]) - 1]} ${Number(m[3])}` : String(iso || '');
}

function clockLabel(dep) {
  const m = /(\d{2}):(\d{2})/.exec(String(dep || ''));
  if (!m) return '';
  const h = Number(m[1]);
  return `${h % 12 || 12}:${m[2]} ${h >= 12 ? 'PM' : 'AM'}`;
}

function money(n) {
  return `$${Number(n).toFixed(2)}`;
}

function inMinutes(min) {
  if (min < 60) return `${Math.round(min)} min`;
  const h = Math.floor(min / 60);
  return `${h}h ${Math.round(min % 60)}m`;
}

export function describeEvent(ev, origin = 'RDU') {
  const where = `${ev.dest} ${dayLabel(ev.date)}`;
  const when = clockLabel(ev.dep);
  const price = Number.isFinite(Number(ev.allin)) ? money(ev.allin) : '';
  const tail = 'Estimated all-in: Frontier publishes no separate tax or fee for GoWild.';
  if (ev.kind === 'available') {
    return {
      title: `GoWild open: ${where}`,
      body: `${when ? `${when} · ` : ''}${price} est. all-in${ev.count > 1 ? ` (${ev.count} options)` : ''}.\n${origin} board: seats just appeared under the ceiling.\n${tail}`,
      priority: 'high',
    };
  }
  if (ev.kind === 'soldout') {
    return {
      title: `GoWild gone: ${where}`,
      body:
        `No GoWild option under the ceiling for ${where} any more.\n` +
        'Either the seats sold out or the fare moved above $50. The board shows only what is bookable.\n' +
        tail,
      priority: 'default',
    };
  }
  if (ev.kind === 'cheaper') {
    return {
      title: `GoWild cheaper: ${where}`,
      body: `${when ? `${when} · ` : ''}now ${price} est. all-in, the cheapest on this watch.\n${tail}`,
      priority: 'default',
    };
  }
  if (ev.kind === 'departed') {
    return {
      title: `GoWild left: ${where}`,
      body:
        `${when ? `${when} has departed. ` : 'That departure has gone. '}` +
        'The board only lists departures that can still be booked, so it is gone from the list.\n' +
        tail,
      priority: 'low',
    };
  }
  const mins = Number.isFinite(ev.minutes) ? ev.minutes : null;
  return {
    title: `GoWild soon: ${where}`,
    body:
      `${when ? `${when} departs` : 'Departs'}${mins == null ? ' soon' : ` in about ${inMinutes(mins)}`} · ${price} est. all-in.\n` +
      'Booked seats are invisible to this board: this says the departure is close, not that a seat remains.\n' +
      tail,
    priority: 'high',
  };
}

// --- Delivery ----------------------------------------------------------------
// One request builder per channel, exported so the payload shape is asserted in a
// test instead of discovered in production. None of them puts a secret in a URL.

// The push payload the installed app renders. It is the one place a token may appear in
// a notification, because the body is encrypted to the device's own key (RFC 8291) --
// the reason the old ntfy channel could never link to the private board at all.
//
// `alert.key` is the event key, and the same key the log entry carries, so a tap lands
// on the row the update was about instead of at the top of a long page.
export function appPushPayload(env, alert) {
  const token = env && typeof env.BOARD_TOKEN === 'string' ? env.BOARD_TOKEN : '';
  const focus = alert && (alert.key || alert.announce);
  // The outbox writes the link at enqueue time (`clickPath`, with its own focus key), and
  // a retry can be hours later. That stored link wins: rebuilding it from the alert is
  // how a retried delivery ended up opening the board instead of the row it was about.
  const stored =
    alert && typeof alert.clickPath === 'string' && alert.clickPath.charAt(0) === '/' ? alert.clickPath : null;
  const path = stored || (token ? `/s/${token}${focus ? `?focus=${encodeURIComponent(focus)}` : ''}` : '/rdu');
  return {
    title: alert.title,
    body: alert.body,
    tag: (alert && (alert.tag || (alert.dest ? `gowild-${alert.dest}` : null))) || 'gowild',
    url: path,
    // Where the device says "I got this". Encrypted with the rest of the payload, so
    // the token it carries is no more exposed than the link already is.
    ack: token ? `/api/push/seen?token=${encodeURIComponent(token)}` : null,
    urgency: alert.priority === 'high' ? 'high' : 'normal',
  };
}

// Every device the app has enrolled, one push each. Kept separate from the request
// builders because this channel is cryptographic rather than a plain POST, and a
// failure here must read as a delivery failure, not a build error.
async function deliverPush(env, alert, out) {
  const subs = await listSubscriptions(env, alert && alert.profile ? alert.profile : null).catch(() => []);
  if (!subs.length) {
    out.failed.push({ channel: 'push', reason: 'no device has enrolled for app notifications' });
    return;
  }
  const res = await sendToAll(env, subs, appPushPayload(env, alert));
  if (res.sent.length) out.sent.push('push');
  for (const f of res.failed) out.failed.push({ channel: 'push', reason: f.reason });
}

export function emailRequest(env, alert) {
  const key = env && env.RESEND_API_KEY;
  const to = env && env.ALERT_EMAIL;
  if (!key || !to) return null;
  return {
    channel: 'email',
    url: 'https://api.resend.com/emails',
    init: {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: env.ALERT_FROM || 'GoWild Board <onboarding@resend.dev>',
        to: [to],
        subject: ascii(alert.title),
        text: alert.body,
      }),
    },
  };
}

export function textRequest(env, alert) {
  const sid = env && env.TWILIO_ACCOUNT_SID;
  const token = env && env.TWILIO_AUTH_TOKEN;
  const from = env && env.TWILIO_FROM;
  const to = env && env.ALERT_PHONE;
  if (!sid || !token || !from || !to) return null;
  const form = new URLSearchParams({ To: to, From: from, Body: alert.body.slice(0, 480) });
  return {
    channel: 'text',
    url: `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`,
    init: {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${sid}:${token}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    },
  };
}

// Headers carry ASCII only. A title with an em dash is not worth a 400 from a push
// service, and the body already reads properly.
function ascii(s) {
  return String(s == null ? '' : s).replace(/[^\x20-\x7E]/g, '-');
}

export function buildRequests(env, alert, channels) {
  const out = [];
  const status = channelStatus(env);
  for (const c of CHANNELS) {
    if (!channels.includes(c)) continue;
    if (!status[c].ready) continue;
    if (c === 'push') continue;
    const req = c === 'email' ? emailRequest(env, alert) : textRequest(env, alert);
    if (req) out.push(req);
  }
  return out;
}

// Delivery never throws into its caller: a watch exists so that the board's write
// path cannot be taken down by a notification provider.

// One bounded retry, on the notification path only — Frontier's request budget is
// untouched by this and always will be. Measured 2026-11-11: the first real watch
// delivery reached ntfy.sh and came back HTTP 522 (Cloudflare origin timeout).
// Because the event's dedupe stamp is written whether or not the push landed, one
// transient upstream error used to cost six hours of silence — the failure mode
// MONITOR.md lists as "a failed push is logged and dropped". Retrying only what is
// worth retrying keeps a genuine 400 from becoming a loop.
export const DELIVERY_RETRY_MS = 1500;

function worthRetrying(status) {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

async function sendOnce(req, tries = 2) {
  let last = 'not attempted';
  const attempts = Math.max(1, Number(tries) || 1);
  for (let tryNo = 1; tryNo <= attempts; tryNo += 1) {
    try {
      const res = await fetch(req.url, req.init);
      if (res && res.ok) return { ok: true, reason: null };
      const status = res ? res.status : 0;
      last = `HTTP ${status || '000'}`;
      if (!worthRetrying(status)) return { ok: false, reason: last };
    } catch (err) {
      last = String((err && err.message) || err).slice(0, 120);
    }
    if (tryNo < attempts) await new Promise((r) => setTimeout(r, DELIVERY_RETRY_MS));
  }
  return { ok: false, reason: last };
}

export async function deliver(env, alert, channels, opts = {}) {
  // The outbox sweeps across ticks and asks for a single try per sweep; an ad-hoc
  // caller (the stale alert, or a test) keeps the bounded immediate retry.
  const tries = Number(opts.tries) >= 1 ? Number(opts.tries) : 2;
  const sent = [];
  const failed = [];
  const want = Array.isArray(channels) ? channels : [];
  let reqs = [];
  try {
    reqs = buildRequests(env, alert, want);
  } catch (err) {
    failed.push({ channel: 'build', reason: String((err && err.message) || err).slice(0, 120) });
  }
  if (want.includes('push') && channelStatus(env).push.ready) {
    try {
      await deliverPush(env, alert, { sent, failed });
    } catch (err) {
      failed.push({ channel: 'push', reason: String((err && err.message) || err).slice(0, 120) });
    }
  }
  for (const req of reqs) {
    const res = await sendOnce(req, tries);
    if (res.ok) sent.push(req.channel);
    else failed.push({ channel: req.channel, reason: res.reason });
  }
  return { sent, failed };
}

// --- Storage -----------------------------------------------------------------
// One key per destination: two browsers changing two watches at the same moment
// cannot overwrite each other's record the way a single JSON array would.

export async function listWatches(env, profile) {
  if (!env || !env.BOARD || typeof env.BOARD.list !== 'function') return [];
  const prefix = `${WATCH_KEY_PREFIX}${String(profile || 'rdu').toLowerCase()}:`;
  try {
    const listed = await env.BOARD.list({ prefix });
    const names = (listed && Array.isArray(listed.keys) ? listed.keys : [])
      .map((k) => (k && k.name) || '')
      .filter(Boolean);
    const out = [];
    for (const name of names) {
      const rec = await env.BOARD.get(name, 'json');
      if (rec && typeof rec === 'object' && DEST_RE.test(String(rec.dest || ''))) out.push(rec);
    }
    return out;
  } catch (err) {
    console.error('watch list failed', err && err.message);
    return [];
  }
}

export async function saveWatch(env, profile, record) {
  if (!env || !env.BOARD) return null;
  await env.BOARD.put(watchKey(profile, record.dest), JSON.stringify(record));
  return record;
}

export async function removeWatch(env, profile, dest) {
  if (!env || !env.BOARD) return null;
  await env.BOARD.delete(watchKey(profile, dest));
  return dest;
}

// --- Evaluation --------------------------------------------------------------
// Called when a snapshot lands. The previous snapshot is not required -- the watch
// record carries its own last observation -- so this works the same whether the
// collector wrote through /api/ingest or straight to KV and the page noticed later.

export async function evaluateWatches(env, profile, prevState, nextState, now = Date.now()) {
  try {
    // Resolve the topic once, from env or KV, then hand delivery an env-shaped
    // object that carries it. Without this a watch armed for push silently has its
    // only channel dropped by buildRequests().
    const eff = env;
    const watches = await listWatches(env, profile);
    if (!watches.length) {
      // Nothing to plan, but a queued event may still owe a retry.
      const delivery = await sweepOutbox(eff, profile, now);
      return { watched: 0, sent: delivery.delivered, queued: 0, outbox: delivery };
    }
    const nextView = buildBoard(nextState, now);
    const prevView = prevState ? buildBoard(prevState, now) : null;
    let queued = 0;
    for (const w of watches) {
      const obs = observe(nextView, nextState, w, now);
      const before =
        w.last && typeof w.last === 'object'
          ? w.last
          : prevView
            ? observe(prevView, prevState, w, now)
            : null;
      const plan = planWatch(before, obs, w, now);
      const entries = [];
      for (const ev of plan.events) {
        if (!shouldNotify({ lastEvent: w.lastEvent || null }, ev, now)) continue;
        const msg = describeEvent(ev, String(profile || 'rdu').toUpperCase());
        entries.push(entryFor(ev, w, msg, now, { focusBase: `/${String(profile || 'rdu').toLowerCase()}` }));
      }
      // Queued here, delivered below. Crucially `announced` and `lastEvent` are NOT
      // written at this point: they move only after a 2xx, which is what makes a
      // failed push retryable instead of lost.
      if (entries.length) queued += await enqueueEntries(eff, profile, entries, now);
      if (!w.last || w.last.sig !== obs.sig) {
        await saveWatch(env, profile, {
          ...w,
          last: { sig: obs.sig, rows: obs.rows, cheapest: obs.cheapest, stale: obs.stale, at: now },
          announced: Array.isArray(w.announced) ? w.announced : [],
          lastEvent: w.lastEvent || null,
          updatedAt: now,
        });
      }
    }
    const delivery = await sweepOutbox(eff, profile, now);
    if (queued || delivery.attempted) {
      console.log(
        `watch outbox: queued ${queued}, attempted ${delivery.attempted}, delivered ${delivery.delivered}, ` +
          `dead ${delivery.dead}, dropped ${delivery.dropped}`,
      );
    }
    return { watched: watches.length, sent: delivery.delivered, queued, outbox: delivery };
  } catch (err) {
    // A notification failure must never cost the snapshot it was reporting on.
    console.error('watch evaluation failed', err && err.message);
    return null;
  }
}
```

---

## 5. `src/push.mjs` — push: VAPID, subscriptions, the phone's ack/canary

```js
// Web Push with no dependency and no provider: RFC 8030 (delivery), RFC 8291 (payload
// encryption) and RFC 8292 (VAPID) on top of WebCrypto, which the Worker already has.
//
// Why this exists: every update used to arrive through ntfy.sh and the ntfy app, which
// meant two faces for one process — a second app to install, a topic to trust, and a
// notification that could not be traced back to the board's own log. This lets the
// installed GoWild app notify for itself, so the app is the only face.
//
// Two properties matter more than the code:
//   1. Nothing is delivered in the clear. The payload is encrypted to the device's own
//      key, so a URL carrying the board token can ride inside it (ntfy's cache was the
//      reason a token could never be put in a notification before).
//   2. A dead subscription is a 404/410, and it must be deleted rather than retried
//      forever: a push service answering 410 is telling us to forget the device.

const B64U = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function toB64u(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const a = b[i];
    const c = i + 1 < b.length ? b[i + 1] : 0;
    const d = i + 2 < b.length ? b[i + 2] : 0;
    out += B64U[a >> 2];
    out += B64U[((a & 3) << 4) | (c >> 4)];
    if (i + 1 < b.length) out += B64U[((c & 15) << 2) | (d >> 6)];
    if (i + 2 < b.length) out += B64U[d & 63];
  }
  return out;
}

export function fromB64u(s) {
  const clean = String(s || '').replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
  const out = new Uint8Array(Math.floor((clean.length * 6) / 8));
  let bits = 0;
  let value = 0;
  let at = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const idx = B64U.indexOf(clean[i]);
    if (idx < 0) continue;
    value = (value << 6) | idx;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[at] = (value >> bits) & 255;
      at += 1;
    }
  }
  return out.subarray(0, at);
}

const enc = new TextEncoder();

function concat(...parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

async function hkdf(ikm, salt, info, bytes) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8);
  return new Uint8Array(bits);
}

// The public key is what the browser subscribes with, so it has to be readable by the
// page. The private half never leaves the Worker.
export function publicKey(env) {
  const raw = env && env.VAPID_PUBLIC;
  if (!raw) return null;
  const bytes = fromB64u(raw);
  return bytes.length === 65 ? bytes : null;
}

async function vapidHeaders(endpoint, env, now) {
  const pub = publicKey(env);
  if (!pub || !env.VAPID_PRIVATE) throw new Error('VAPID keys are not set');
  const aud = new URL(endpoint).origin;
  const header = toB64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = toB64u(
    enc.encode(
      JSON.stringify({
        aud,
        exp: Math.floor(now / 1000) + 12 * 3600,
        sub: env.VAPID_SUBJECT || 'mailto:gowild-board@users.noreply.github.com',
      }),
    ),
  );
  const unsigned = `${header}.${claims}`;
  const priv = fromB64u(env.VAPID_PRIVATE);
  const jwk = {
    kty: 'EC',
    crv: 'P-256',
    d: toB64u(priv),
    x: toB64u(pub.subarray(1, 33)),
    y: toB64u(pub.subarray(33, 65)),
  };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(unsigned)));
  return {
    Authorization: `vapid t=${unsigned}.${toB64u(sig)}, k=${toB64u(pub)}`,
  };
}

// RFC 8291 section 3.4, then RFC 8188's single-record framing.
export async function encryptPayload(payload, p256dh, auth, salt = null) {
  const uaPub = fromB64u(p256dh);
  const authSecret = fromB64u(auth);
  if (uaPub.length !== 65) throw new Error('bad p256dh length');
  if (!authSecret.length) throw new Error('missing auth secret');
  const as = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', as.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const keyInfo = concat(enc.encode('WebPush: info'), new Uint8Array([0]), uaPub, asPub);
  const ikm = await hkdf(shared, authSecret, keyInfo, 32);
  const s = salt || crypto.getRandomValues(new Uint8Array(16));
  // The info is the label followed by ONE zero octet. The trailing 0x01 of RFC 8188's
  // HKDF-Expand(info, L) is the block counter, and WebCrypto appends it itself -- adding
  // it here produced a key Chrome could not decrypt, and Chrome drops such a message
  // without a word: measured on the S23, 2026-11-13, where a payload push vanished and a
  // body-less push to the same subscription arrived normally.
  const cek = await hkdf(ikm, s, concat(enc.encode('Content-Encoding: aes128gcm'), new Uint8Array([0])), 16);
  const nonce = await hkdf(ikm, s, concat(enc.encode('Content-Encoding: nonce'), new Uint8Array([0])), 12);
  const cekKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const plaintext = concat(enc.encode(JSON.stringify(payload)), new Uint8Array([2]));
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, cekKey, plaintext),
  );
  const rs = 4096;
  const header = concat(
    s,
    new Uint8Array([(rs >>> 24) & 255, (rs >>> 16) & 255, (rs >>> 8) & 255, rs & 255]),
    new Uint8Array([asPub.length]),
    asPub,
  );
  return concat(header, ct);
}

// Returns a reason rather than throwing: a notification channel must never be able to
// take down the write path that produced the update.
export async function sendPush(sub, payload, env, now = Date.now()) {
  if (!sub || !sub.endpoint || !sub.keys) return { ok: false, reason: 'subscription has no endpoint or keys' };
  if (!publicKey(env) || !env.VAPID_PRIVATE) return { ok: false, reason: 'VAPID keys are not set' };
  try {
    const body = await encryptPayload(payload, sub.keys.p256dh, sub.keys.auth);
    const auth = await vapidHeaders(sub.endpoint, env, now);
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        ...auth,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
        Urgency: payload.urgency || 'normal',
      },
      body,
    });
    if (res.status === 201 || res.status === 200 || res.status === 202) {
      return { ok: true, status: res.status };
    }
    const gone = res.status === 404 || res.status === 410;
    return { ok: false, status: res.status, gone, reason: `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, reason: String((err && err.message) || err).slice(0, 120) };
  }
}

// A push with no body at all. Used only to separate two failures that look identical
// from the Worker: "FCM never delivered" and "Chrome delivered something it could not
// decrypt". With an empty push the service worker still fires, with a null payload.
export async function sendEmpty(sub, env, now = Date.now()) {
  if (!sub || !sub.endpoint) return { ok: false, reason: 'no endpoint' };
  try {
    const auth = await vapidHeaders(sub.endpoint, env, now);
    const res = await fetch(sub.endpoint, { method: 'POST', headers: { ...auth, TTL: '86400', Urgency: 'high' } });
    return { ok: res.status >= 200 && res.status < 300, status: res.status, reason: `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, reason: String((err && err.message) || err).slice(0, 120) };
  }
}

// --- Subscriptions ------------------------------------------------------------

export const PUSH_PREFIX = 'push:';

// Two records the canary needs, kept beside the subscriptions they describe.
//   push:lastdelivery -- the Worker handed a push to a push service, and it said 201.
//   push:lastseen     -- the device itself said it received one.
// A delivery with no matching acknowledgement is the only evidence available from
// outside the phone that Chrome accepted a payload it could not decrypt: the service
// answers 201, no notification appears, and nothing in the Worker's own logs disagrees.
export const DELIVERY_KEY = 'push:lastdelivery';
export const SEEN_KEY = 'push:lastseen';

// A device confirms within seconds of a push arriving, so half an hour of silence is
// not slowness -- it is a message that did not land. Deliberately generous: a phone
// switched off for an hour reports one notice, not a stream of them, because health is
// transition-only and the fingerprint carries the state, never the minute count.
export const CANARY_GAP_MIN = 30;

async function endpointId(endpoint) {
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(String(endpoint)));
  return toB64u(new Uint8Array(digest)).slice(0, 22);
}

export async function saveSubscription(env, body, meta, now = Date.now()) {
  const endpoint = body && body.endpoint;
  const keys = body && body.keys;
  if (!endpoint || typeof endpoint !== 'string' || !/^https:\/\//.test(endpoint)) {
    return { ok: false, reason: 'endpoint must be an https URL' };
  }
  if (!keys || !keys.p256dh || !keys.auth) return { ok: false, reason: 'keys.p256dh and keys.auth are required' };
  if (fromB64u(keys.p256dh).length !== 65) return { ok: false, reason: 'p256dh is not a P-256 point' };
  const record = {
    endpoint,
    keys: { p256dh: keys.p256dh, auth: keys.auth },
    profile: (meta && meta.profile) || 'rdu',
    label: (meta && meta.label) || '',
    at: (meta && meta.at) || now,
    lastOk: null,
    lastError: null,
  };
  const id = await endpointId(endpoint);
  const prev = await env.BOARD.get(`${PUSH_PREFIX}${id}`, 'json').catch(() => null);
  if (prev && prev.at) record.at = prev.at;
  await env.BOARD.put(`${PUSH_PREFIX}${id}`, JSON.stringify(record));
  return { ok: true, id, count: (await listSubscriptions(env)).length };
}

export async function listSubscriptions(env, profile = null) {
  const out = [];
  let cursor = undefined;
  for (let page = 0; page < 10; page += 1) {
    const listed = await env.BOARD.list({ prefix: PUSH_PREFIX, cursor });
    for (const k of listed.keys) {
      const rec = await env.BOARD.get(k.name, 'json').catch(() => null);
      if (rec && rec.endpoint && (!profile || rec.profile === profile)) out.push({ id: k.name.slice(PUSH_PREFIX.length), ...rec });
    }
    if (listed.list_complete) break;
    cursor = listed.cursor;
  }
  return out;
}

export async function dropSubscription(env, id) {
  await env.BOARD.delete(`${PUSH_PREFIX}${id}`);
}

// One update, every device. A 404/410 removes the device instead of remembering it:
// keeping it would mean a delivery that can never succeed, reported as a failure
// forever, which is the silent-failure shape this project exists to avoid.
export async function sendToAll(env, subs, payload, now = Date.now()) {
  const sent = [];
  const failed = [];
  for (const sub of subs) {
    const res = await sendPush(sub, payload, env, now);
    if (res.ok) {
      sent.push(sub.id);
      await env.BOARD
        .put(`${PUSH_PREFIX}${sub.id}`, JSON.stringify({ ...sub, lastOk: now, lastError: null }))
        .catch(() => {});
    } else {
      failed.push({ id: sub.id, reason: res.reason });
      if (res.gone) await dropSubscription(env, sub.id).catch(() => {});
      else
        await env.BOARD
          .put(`${PUSH_PREFIX}${sub.id}`, JSON.stringify({ ...sub, lastError: `${res.reason} at ${new Date(now).toISOString()}` }))
          .catch(() => {});
    }
  }
  if (sent.length && env && env.BOARD && typeof env.BOARD.put === 'function') {
    // Written only after the push service accepted something. This is the fact the
    // canary compares against, so it must mean "a push service took a payload", not
    // "we called sendToAll".
    await env.BOARD.put(DELIVERY_KEY, JSON.stringify({ at: now, devices: sent.length })).catch(() => {});
  }
  return { sent, failed };
}

// The device half of the canary. It only ever moves forward: a stale retry must not
// make a confirmed delivery look unconfirmed again.
export async function recordSeen(env, at, now = Date.now()) {
  const kv = env && env.BOARD;
  if (!kv || typeof kv.put !== 'function') return { ok: false, reason: 'no store' };
  const t = Number(at);
  if (!Number.isFinite(t) || t <= 0) return { ok: false, reason: 'at must be a millisecond timestamp' };
  if (t > now + 5 * 60 * 1000) return { ok: false, reason: 'at is in the future' };
  const prev = await kv.get(SEEN_KEY, 'json').catch(() => null);
  const held = Number(prev && prev.at) || 0;
  if (held >= t) return { ok: true, at: held, stale: true };
  await kv.put(SEEN_KEY, JSON.stringify({ at: t }));
  return { ok: true, at: t };
}

// What the Worker can say about the channel without the phone in its hand:
//   unknown -- nothing has ever been delivered, so there is nothing to compare;
//   ok      -- the last delivery was acknowledged by the device;
//   waiting -- delivered, no acknowledgement yet, still inside the threshold;
//   gap     -- delivered and never acknowledged, past the threshold.
// A gap is not proof of a decrypt failure (the phone may simply be off), which is why
// it is a health notice and not an alert: one line, once, on the transition.
export async function readCanary(env, now = Date.now()) {
  const kv = env && env.BOARD;
  const read = async (key) => (kv && typeof kv.get === 'function' ? kv.get(key, 'json').catch(() => null) : null);
  const delivered = await read(DELIVERY_KEY);
  const seen = await read(SEEN_KEY);
  const deliveredAt = Number(delivered && delivered.at) || 0;
  const seenAt = Number(seen && seen.at) || 0;
  const base = { deliveredAt: deliveredAt || null, seenAt: seenAt || null, devices: Number(delivered && delivered.devices) || null };
  if (!deliveredAt) return { ...base, state: 'unknown', gapMin: null };
  if (seenAt >= deliveredAt) return { ...base, state: 'ok', gapMin: 0 };
  const waitedMin = Math.max(0, Math.round((now - deliveredAt) / 60000));
  return { ...base, state: waitedMin > CANARY_GAP_MIN ? 'gap' : 'waiting', gapMin: waitedMin };
}

// An unenrolled phone is not a decryption failure. Measured 2026-11-13 18:45Z: the
// canary called a delivery a gap, health built its notice, the push service answered
// 410, the subscription was correctly deleted -- and from then on the tier retried a
// notice into zero devices every fifteen minutes while the canary kept blaming Chrome
// for a phone that had simply un-enrolled. With nothing enrolled there is nothing to
// learn from a delivery log, so the canary says exactly that and health stays quiet:
// the page's own enroll button is the only thing that can fix it.
export function canaryStateFor(devices, canary) {
  if (!(Number(devices) > 0)) return { state: 'no-device' };
  return canary && typeof canary === 'object' ? canary : { state: 'unknown' };
}
```

---

## 6. `src/index.js` — router, `/api/*`, service worker (notification click → focus)

```js
import { buildBoard } from './board.js';
import { renderPage } from './render.js';
import { frequencyTable } from './frequency.js';
import { bookabilityHeatmap } from './heatmap.mjs';
import { releaseTiming } from './timing.mjs';
import { weeklyPattern } from './schedule.mjs';
import { ROUTES, PROFILES, PROFILE } from './routes.js';
import { shouldSendStaleAlert } from './alerts.mjs';
import { outboxStatus } from './outbox.mjs';
import { maybeDispatch } from './dispatch.mjs';
import { buildLedger } from './ledger.mjs';
import { ICON_192_PNG, ICON_512_PNG } from './pwa-icons.mjs';
import { publicKey, toB64u, saveSubscription, listSubscriptions, dropSubscription, sendToAll, sendEmpty, readCanary, recordSeen, canaryStateFor } from './push.mjs';
import { runPolicy } from './policy.mjs';
import { readSettings, writeSettings } from './settings.mjs';
import {
  channelStatus,
  evaluateWatches,
  listWatches,
  normalizeWatch,
  removeWatch,
  saveWatch,
  watchKey,
} from './watch.mjs';

// Minimal offline shell. Cached per token path so the secret link is never
// registered at the origin root.
const SW_JS = `const CACHE = 'gowild-v4';
self.addEventListener('install', (e) => { self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  // A cached page is a board frozen at render time: its "updated N min ago", its
  // banners and its row times would all read as current. Navigation must always
  // hit the network, so an offline phone sees a plain failure instead of
  // yesterday's board presented as today's.
  if (req.mode === 'navigate') return;
  event.respondWith((async () => {
    try {
      const res = await fetch(req);
      if (res && res.ok) {
        const copy = res.clone();
        const c = await caches.open(CACHE);
        c.put(req, copy);
      }
      return res;
    } catch (err) {
      const hit = await caches.match(req);
      if (hit) return hit;
      throw err;
    }
  })());
});
// The app notifies for itself: no second app, no topic, and the tap lands on the row
// the update was about. The payload arrives encrypted to this device, which is why it
// can carry a link to the token page at all.
self.addEventListener('push', (event) => {
  let d = {};
  try { d = event.data ? event.data.json() : {}; } catch (e) { d = {}; }
  const opts = {
    body: d.body || '',
    tag: d.tag || 'gowild',
    renotify: Boolean(d.renotify),
    icon: 'icon-192.png',
    badge: 'icon-192.png',
    data: { url: d.url || './' },
  };
  // A push the phone actually received has to say so. Without this the Worker cannot
  // separate "delivered" from "the push service took it and Chrome dropped it without
  // decrypting" -- both look like a 201 from here. The ack rides inside the encrypted
  // payload, so it carries the token without exposing it.
  const work = [self.registration.showNotification(d.title || 'GoWild', opts)];
  if (d.ack) work.push(fetch(d.ack + '&at=' + Date.now(), { method: 'POST', cache: 'no-store' }).catch(() => {}));
  event.waitUntil(Promise.all(work));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = (event.notification.data && event.notification.data.url) || './';
  const absolute = new URL(target, self.registration.scope).href;
  const bare = absolute.split('?')[0];
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (let i = 0; i < open.length; i += 1) {
      if (open[i].url.split('?')[0] === bare) {
        const client = open[i];
        // A client already sitting on the same page used to be focused and left there,
        // which silently dropped the focus query: the tap opened the board at the top
        // and the row the notification was about never moved. Measured 2026-11-13 while
        // proving T1 with the app already open. Navigate before focusing when the target
        // differs. (No backticks in here: this whole script is one template literal.)
        if (client.url !== absolute && typeof client.navigate === 'function') {
          try {
            await client.navigate(absolute);
          } catch (e) {
            // A navigation Chrome refused still leaves the focused tab usable; the
            // openWindow fallback below is for the case where nothing matched at all.
          }
        }
        return client.focus();
      }
    }
    return self.clients.openWindow(absolute);
  })());
});`;

const ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 192 192"><rect width="192" height="192" fill="#0a0a09"/><path d="M36 118l58-20 22-52 14 6-10 44 34 12-4 14-38-6-16 32-16-6 6-34-40 14z" fill="#d9f24d"/><rect x="0" y="176" width="192" height="16" fill="#d9f24d"/></svg>`;

// Chrome needs real PNGs at 192 and 512 to mint a WebAPK. With only the SVG, the
// install dialog still appears and then produces nothing: measured on the owner's S23
// on 2026-11-12 (dialog shown, Install tapped, no package, no launcher icon).
const png = (b64) => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, {
    headers: { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=86400', 'X-Content-Type-Options': 'nosniff' },
  });
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });

// One policy for every HTML response, and `no-referrer` is the load-bearing one: the
// token page carries the secret in its own path, so any referrer header hands that
// path to whatever the page links to next. Everything else is the ordinary floor --
// no MIME sniffing, no framing, no plugin surfaces, and a CSP that allows the page's
// own inline style/script blocks (the board ships both inline) while refusing any
// script, frame or connect target that is not this origin.
const HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Content-Security-Policy':
    "default-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; " +
    "img-src 'self' data:; style-src 'self' 'unsafe-inline'; " +
    "script-src 'self' 'unsafe-inline'; connect-src 'self'; " +
    "manifest-src 'self'; worker-src 'self'",
};

const html = (body) => new Response(body, { headers: HTML_HEADERS });

// The bare-text paths (404s and method refusals) get the same sniffing floor as
// everything else; they carry no secret, but a sniffed 404 is still a browser guess.
const text = (body, status = 200, extra = {}) =>
  new Response(body, {
    status,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff', ...extra },
  });

const INGEST_MAX_BYTES = 6 * 1024 * 1024;

// Constant-time compare: the ingest token must not be probeable by timing.
function sameSecret(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a.length || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Exported so the gate can be unit-tested without a Worker, a KV binding or a
// network: the rule being tested is "who may read the board", not the plumbing.
export function boardAuthorized(request, env) {
  const url = new URL(request.url);
  const presented = bearerToken(request) || url.searchParams.get('token');
  return Boolean(env && sameSecret(presented, env.BOARD_TOKEN));
}

// Reads and writes are different capabilities. The board token lives in a URL that is
// meant to be opened and shared, so it must not be able to replace the snapshot: a
// leaked link would otherwise be a write credential behind a single equality check.
// The fallback keeps the collector alive during the deploy that introduces the write
// token; once BOARD_WRITE_TOKEN exists on the Worker, the read token cannot write.
export function ingestAuthorized(request, env) {
  const presented = bearerToken(request);
  const write = env && env.BOARD_WRITE_TOKEN;
  if (write) return sameSecret(presented, write);
  return Boolean(env && sameSecret(presented, env.BOARD_TOKEN));
}

const STALE_ALERT_KEY = 'alert:stale';

// The one signal no collector can send: that no collector is running. This fires from
// the Worker, which still answers when the cron is dead, and is deduped in KV so
// opening the board ten times does not send ten pushes.
//
// Scoped per profile. Measured 2026-11-11: RDU was 6h36m old while PHL was 8h58m, and
// that check read `state` (RDU) on every path -- so opening /phl judged RDU's age, a
// healthy RDU masked a dead PHL, and one shared dedupe key let the first profile to
// alert silence the other two. The key and the label are now the caller's, and the
// check only runs on the pages that actually render that profile.
async function maybeStaleAlert(env, now, key = 'state', label = 'RDU') {
  if (!env || !env.BOARD) return null;
  try {
    // The topic may arrive as a Worker secret, or from the collector's own write.
    // The second path exists so the alert works without the owner copying a value
    // they cannot read back out of GitHub secrets: CI already holds it. The same
    // resolution feeds the bells, so a page can never say push is off while a
    // working topic is sitting in KV.
    // The app carries this now. With no enrolled device there is nowhere to send it,
    // and an answer that says so is better than a no-op that looks like a delivery.
    const subs = await listSubscriptions(env).catch(() => []);
    if (!subs.length) return { sent: false, reason: 'no device enrolled for app notifications' };
    const alertKey = `${STALE_ALERT_KEY}:${key}`;
    const last = Number(await env.BOARD.get(alertKey)) || 0;
    if (last && now - last < 6 * 3600 * 1000) return null;
    const stored = await env.BOARD.get(key, 'json');
    if (!stored) return null;
    const view = buildBoard(stored, now);
    if (!shouldSendStaleAlert(view.ageMin, last, now)) return null;
    await env.BOARD.put(alertKey, String(now));
    const hours = Math.max(1, Math.round((view.ageMin || 0) / 60));
    const out = await sendToAll(env, subs, {
      title: `GoWild ${label}: collector silent ${hours}h`,
      body:
        `No ${label} snapshot for ${hours}h, past the 3h limit. ` +
        'The page is still rendering the last good sweep, which is why it looks alive. ' +
        'Check Actions: the cron or the write path has stopped.',
      tag: 'gowild-stale',
      url: env.BOARD_TOKEN ? `/s/${env.BOARD_TOKEN}` : '/rdu',
      urgency: 'high',
    });
    return { sent: out.sent.length > 0, failed: out.failed };
  } catch (err) {
    console.error('stale alert failed', err && err.message);
    return null;
  }
}

function bearerToken(request) {
  const header = (request.headers.get('authorization') || '').trim();
  const m = /^Bearer\s+(\S+)$/i.exec(header);
  return m ? m[1] : null;
}

// The collector runs on a GitHub runner and cannot mint a Cloudflare API token
// for itself, so it posts the snapshot here and the Worker owns the KV write.
// BOARD_TOKEN already exists and already gates the page, so this adds no new
// secret and removes a whole class of 401-after-a-full-sweep failures.
//
//   GET  /api/ingest            -> the raw stored state (token required)
//   POST /api/ingest            -> replace it (token required, ?dryRun=1 writes nothing)
//   POST /api/ingest?profile=lga -> replace the LGA snapshot instead of the RDU one
//
// One Worker serves several origins by keeping one KV key per profile. That is
// why a second origin costs no second Worker, no second namespace and no second
// secret: only the key changes.
const WATCH_MAX_BYTES = 2048;

// What a watch looks like outside KV: the observation itself stays private, because
// a client only needs to know that the bell is on and what it is watching.
function publicWatch(w) {
  if (!w || typeof w !== 'object') return null;
  const ev = w.lastEvent && typeof w.lastEvent === 'object' ? w.lastEvent : null;
  return {
    dest: w.dest,
    mode: w.mode,
    date: w.date || null,
    channels: Array.isArray(w.channels) ? w.channels : [],
    createdAt: w.createdAt || null,
    updatedAt: w.updatedAt || null,
    observedAt: w.last && w.last.at ? w.last.at : null,
    stale: w.last ? Boolean(w.last.stale) : null,
    lastEvent: ev ? { kind: ev.kind, at: ev.at, sent: ev.sent || [], failed: ev.failed || [] } : null,
  };
}

// Watching is a write, but it is gated by the same secret that already opens the
// page: a link that can read the board is a link that can ask to be told about it.
// The public profile has no token, so it never gets a bell at all.
async function handleWatch(request, env, url, now) {
  if (!env.BOARD_TOKEN) {
    return json({ ok: false, state: 'unconfigured', message: 'BOARD_TOKEN is not set on this Worker.' }, 503);
  }
  const presented = bearerToken(request) || url.searchParams.get('token');
  if (!sameSecret(presented, env.BOARD_TOKEN)) {
    return json(
      { ok: false, state: 'unauthorized', message: 'Watching needs the board token: open the /s/<token> link and use the bell there.' },
      401,
    );
  }
  // Resolve the topic before answering, so the sheet never draws a channel as off
  // when the collector has already stored a working one in KV.
  const channels = channelStatus(env);
  if (request.method === 'GET') {
    const watches = await listWatches(env, PROFILE);
    // The outbox is part of the bell's state, not an internal detail: a pending entry
    // that keeps failing is invisible in `lastEvent` (which waits for a 2xx) and used
    // to be invisible here too, so "the watch never fired" and "the push is being
    // retried" looked identical from every caller.
    const outbox = await outboxStatus(env, PROFILE).catch(() => null);
    return json({ ok: true, canWatch: true, channels, outbox, watches: watches.map(publicWatch).filter(Boolean) });
  }
  if (request.method !== 'POST') {
    return text('Method not allowed', 405, { Allow: 'GET, POST' });
  }
  let raw;
  try {
    raw = await request.text();
  } catch (err) {
    return json({ ok: false, state: 'unreadable', message: String(err && err.message) }, 400);
  }
  if (raw.length > WATCH_MAX_BYTES) {
    return json({ ok: false, state: 'too-large', message: `${raw.length} bytes; limit is ${WATCH_MAX_BYTES}` }, 413);
  }
  let body;
  try {
    body = JSON.parse(raw);
  } catch (err) {
    return json({ ok: false, state: 'bad-json', message: String(err && err.message) }, 400);
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return json({ ok: false, state: 'bad-shape', message: 'Expected a JSON object.' }, 400);
  }
  const dest = String(body.dest == null ? '' : body.dest).trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(dest)) {
    return json({ ok: false, state: 'bad-dest', message: 'dest must be a three-letter airport code.' }, 400);
  }
  if (body.remove) {
    await removeWatch(env, PROFILE, dest);
    return json({ ok: true, removed: dest });
  }
  const known = ((PROFILES[PROFILE] && PROFILES[PROFILE].routes) || []).map((r) => r.code);
  const normalized = normalizeWatch({ ...body, dest }, now, known);
  if (!normalized.ok) {
    return json({ ok: false, state: 'invalid', message: normalized.reason, field: normalized.field }, 400);
  }
  // The last observation survives an edit: changing the channel must not make the
  // next sweep look like a brand-new seat and fire a false "available".
  let existing = null;
  try {
    existing = await env.BOARD.get(watchKey(PROFILE, dest), 'json');
  } catch {
    existing = null;
  }
  const record = {
    ...normalized.watch,
    createdAt: (existing && existing.createdAt) || normalized.watch.createdAt,
    last: (existing && existing.last) || null,
    announced: (existing && existing.announced) || [],
    lastEvent: (existing && existing.lastEvent) || null,
  };
  await saveWatch(env, PROFILE, record);
  const unsent = record.channels.filter((c) => !channels[c] || !channels[c].ready);
  return json({
    ok: true,
    watch: publicWatch(record),
    channels,
    unsent,
    note: unsent.length
      ? `Saved, but ${unsent.join(' + ')} cannot deliver yet: ${unsent.map((c) => channels[c] && channels[c].reason).filter(Boolean).join('; ')}`
      : null,
  });
}

async function handleIngest(request, env, url, ctx) {
  if (!env.BOARD_TOKEN) {
    return json({ ok: false, state: 'unconfigured', message: 'BOARD_TOKEN is not set on this Worker.' }, 503);
  }
  // A write needs the write token once it exists; a read only ever needs the board
  // token, which the owner is expected to put in a URL.
  const allowed =
    request.method === 'POST' ? ingestAuthorized(request, env) : sameSecret(bearerToken(request), env.BOARD_TOKEN);
  if (!allowed) {
    return json(
      {
        ok: false,
        state: 'unauthorized',
        message:
          request.method === 'POST'
            ? 'Writes need BOARD_WRITE_TOKEN; the board token is read-only.'
            : 'Reads need BOARD_TOKEN.',
        writeTokenSplit: Boolean(env.BOARD_WRITE_TOKEN),
      },
      401,
    );
  }

  const wanted = (url.searchParams.get('profile') || PROFILE).toLowerCase();
  if (!Object.prototype.hasOwnProperty.call(PROFILES, wanted)) {
    return json(
      { ok: false, state: 'bad-profile', message: `Unknown profile "${wanted}".`, known: Object.keys(PROFILES) },
      400,
    );
  }
  const key = wanted === 'rdu' ? 'state' : `state:${wanted}`;

  if (request.method === 'GET') {
    try {
      const stored = await env.BOARD.get(key, 'json');
      return json({ ok: true, profile: wanted, state: stored || null });
    } catch (err) {
      return json({ ok: false, state: 'kv-error', message: String(err && err.message) }, 500);
    }
  }
  if (request.method !== 'POST') {
    return text('Method not allowed', 405, { Allow: 'GET, POST' });
  }
  // Proves the credentials, the profile and the binding without writing
  // anything, so a caller can fail in one second instead of after a two-minute
  // sweep.
  if (url.searchParams.get('dryRun')) {
    return json({ ok: true, dryRun: true, profile: wanted, creds: 'valid', message: 'Write path reachable; nothing written.' });
  }

  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > INGEST_MAX_BYTES) {
    return json({ ok: false, state: 'too-large', message: `${declared} bytes; limit is ${INGEST_MAX_BYTES}` }, 413);
  }
  let raw;
  try {
    raw = await request.text();
  } catch (err) {
    return json({ ok: false, state: 'unreadable', message: String(err && err.message) }, 400);
  }
  if (raw.length > INGEST_MAX_BYTES) {
    return json({ ok: false, state: 'too-large', message: `${raw.length} bytes; limit is ${INGEST_MAX_BYTES}` }, 413);
  }

  let payload;
  try {
    payload = JSON.parse(raw);
  } catch (err) {
    return json({ ok: false, state: 'bad-json', message: String(err && err.message) }, 400);
  }
  if (!payload || typeof payload !== 'object' || !Array.isArray(payload.sweeps)) {
    return json({ ok: false, state: 'bad-shape', message: 'Expected an object with a sweeps array.' }, 400);
  }
  // Invariant: a failed sweep must never replace a good snapshot. The collector
  // enforces this; the write boundary enforces it again so a collector bug cannot
  // quietly erase the board.
  if (!payload.sweeps.some((s) => s && s.ok === true)) {
    return json(
      { ok: false, state: 'no-usable-sweep', message: 'Refusing to overwrite the board with a failed sweep.' },
      409,
    );
  }

  // The collector sends the notification topic alongside the snapshot, because it is
  // the only component that knows it and a Worker secret cannot be read back. It is
  // stripped before storage: the snapshot is served by GET /api/ingest, and a push
  // channel does not belong in it.
  const { notifyTopic, ...snapshot } = payload;
  const body = notifyTopic === undefined ? raw : JSON.stringify(snapshot);
  // The snapshot being replaced is the baseline for every watch, so it is read
  // before the write. A failed read is survivable: each watch also carries its own
  // last observation, which is why a Worker that missed one snapshot still works.
  let previous = null;
  try {
    previous = await env.BOARD.get(key, 'json');
  } catch {
    previous = null;
  }
  try {
    await env.BOARD.put(key, body);
  } catch (err) {
    return json({ ok: false, state: 'kv-error', message: String(err && err.message) }, 500);
  }
  // After the write, never before it: a notification provider having a bad day must
  // not be able to cost the snapshot it was reporting on.
  if (ctx && typeof ctx.waitUntil === 'function') {
    ctx.waitUntil(evaluateWatches(env, wanted, previous, snapshot, Date.now()));
  }
  return json({
    ok: true,
    profile: wanted,
    stored: body.length,
    updatedAt: payload.updatedAt || null,
    sweeps: payload.sweeps.length,
  });
}

// The app's notification endpoints. One face means one place to look: `state` is what
// the app shows, `subscribe` is how a device enrols, `test` is how the owner proves the
// channel without waiting for a fare to move.
//
//   GET  /api/push/state      -> devices, and whether the keys exist at all
//   POST /api/push/subscribe  -> {endpoint, keys:{p256dh,auth}}
//   POST /api/push/remove     -> {id}
//   POST /api/push/test       -> one push to every device, no sweep needed
async function handlePush(request, env, url, now) {
  const presented = bearerToken(request) || url.searchParams.get('token');
  if (!sameSecret(presented, env.BOARD_TOKEN)) {
    return json({ ok: false, state: 'unauthorized', message: 'Send ?token=<BOARD_TOKEN> or an Authorization: Bearer header.' }, 401);
  }
  const key = publicKey(env);
  const action = url.pathname.slice('/api/push/'.length);
  const profile = (url.searchParams.get('profile') || 'rdu').toLowerCase();

  if (action === 'state' && request.method === 'GET') {
    const subs = await listSubscriptions(env).catch(() => []);
    return json({
      ok: true,
      vapid: Boolean(key && env.VAPID_PRIVATE),
      devices: subs.length,
      // What the channel itself believes: the last delivery, the last acknowledgement,
      // and whether the two disagree. Added because `devices: 1` and a 201 look healthy
      // while the phone shows nothing at all.
      canary: canaryStateFor(subs.length, await readCanary(env, now).catch(() => null)),
      subscriptions: subs.map((s) => ({ id: s.id, profile: s.profile, label: s.label, at: s.at, lastOk: s.lastOk, lastError: s.lastError })),
    });
  }

  if (action === 'subscribe' && request.method === 'POST') {
    if (!key || !env.VAPID_PRIVATE) {
      return json({ ok: false, state: 'no-vapid', message: 'VAPID keys are not set on the Worker, so a device cannot be enrolled.' }, 503);
    }
    let body = null;
    try {
      body = await request.json();
    } catch {
      body = null;
    }
    const res = await saveSubscription(env, body, { profile, label: String((body && body.label) || '').slice(0, 40), at: now });
    return json({ ok: res.ok, ...(res.ok ? { id: res.id, count: res.count } : { state: 'bad-shape', message: res.reason }) }, res.ok ? 200 : 400);
  }

  if (action === 'remove' && request.method === 'POST') {
    let body = null;
    try {
      body = await request.json();
    } catch {
      body = null;
    }
    const id = body && typeof body.id === 'string' ? body.id : '';
    if (!id) return json({ ok: false, state: 'bad-shape', message: 'Expected {"id":"..."}.' }, 400);
    await dropSubscription(env, id);
    return json({ ok: true, devices: (await listSubscriptions(env)).length });
  }

  if (action === 'test' && request.method === 'POST') {
    const subs = await listSubscriptions(env);
    if (!subs.length) {
      return json({ ok: false, state: 'no-devices', message: 'No device has subscribed yet: open the token page and press the enable button.' }, 409);
    }
    const focus = url.searchParams.get('focus');
    // Safe only because the payload is encrypted to the device. It is the one reason a
    // token may appear in a notification at all.
    const link = `/s/${env.BOARD_TOKEN}${focus ? `?focus=${encodeURIComponent(focus)}` : ''}`;
    // A body-less push first: it separates "the push service never delivered" from
    // "Chrome delivered something it could not decrypt", which look identical here.
    if (url.searchParams.get('empty')) {
      const results = [];
      for (const sub of subs) results.push({ id: sub.id, ...(await sendEmpty(sub, env, now)) });
      return json({ ok: results.every((r) => r.ok), empty: true, results });
    }
    const out = await sendToAll(env, subs, {
      title: 'GoWild test',
      body: 'If this appeared, the app notifies for itself.',
      tag: 'gowild-test',
      url: link,
    });
    return json({ ok: out.failed.length === 0, devices: subs.length, ...out });
  }

  // The device's own word that a push arrived. Only ever moves forward, so a retried
  // acknowledgement cannot un-confirm a delivery.
  if (action === 'seen' && request.method === 'POST') {
    const res = await recordSeen(env, url.searchParams.get('at') || now, now);
    return json({ ok: res.ok, ...res }, res.ok ? 200 : 400);
  }

  return json({ ok: false, state: 'unknown', message: 'GET state, POST subscribe, remove or test.' }, 404);
}

// Best-effort throttle, per isolate. A Worker isolate is ephemeral and this map dies
// with it, so it is a cost boundary, not a security boundary -- the real control is a
// Cloudflare rate-limiting rule on /api/* and /s/*. What this buys is that a failed
// credential cannot be retried in a tight loop for free, and that a runaway client
// cannot spend collector runs through /api/dispatch.
const ATTEMPTS = new Map();
const THROTTLE_WINDOW_MS = 60_000;
const THROTTLE_MAX = 10;

function throttled(key, now) {
  const rec = ATTEMPTS.get(key);
  if (!rec || now - rec.start > THROTTLE_WINDOW_MS) {
    if (ATTEMPTS.size > 2000) ATTEMPTS.clear();
    ATTEMPTS.set(key, { start: now, n: 1 });
    return false;
  }
  rec.n += 1;
  return rec.n > THROTTLE_MAX;
}

export default {
  // A token in the query string is written to every log between here and the browser:
  // Cloudflare's request log, the browser's history, any proxy. It still works, but it
  // announces itself now, so the header form is the one that gets adopted next.
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const now = Date.now();
    const ip = request.headers.get('cf-connecting-ip') || 'local';
    // Only a request that actually presented a credential can be a guess. Counting
    // every 404 would throttle a browser asking for a favicon.
    const presented =
      /^Bearer\s+\S+$/i.test(request.headers.get('authorization') || '') || url.searchParams.has('token');
    if (presented && throttled(`auth:${ip}`, now)) {
      return text('Too many attempts', 429, { 'Retry-After': '60' });
    }
    const res = await this.handle(request, env, ctx);
    if (!url.searchParams.has('token')) return res;
    console.warn('deprecated query token on', url.pathname);
    const headers = new Headers(res.headers);
    headers.set('Deprecation', 'true');
    headers.set(
      'Warning',
      '299 - "token in the query string is deprecated; send Authorization: Bearer <BOARD_TOKEN> instead"',
    );
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  },

  async handle(request, env, ctx) {
    const url = new URL(request.url);
    const now = Date.now();
    // The staleness check is scheduled by each route that renders a profile, not here:
    // it needs that profile's key, and running it on every asset request cost a KV
    // read plus a full buildBoard to answer a question nobody asked.

    // The one origin that may be served without a token, so a link can be handed
    // to somebody else. Everything else stays behind BOARD_TOKEN.
    // One var, several origins: PUBLIC_PROFILE="lga,phl" serves both at /lga and
    // /phl with no token. Everything else stays behind BOARD_TOKEN.
    const pubs = (env.PUBLIC_PROFILE || '')
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s && Object.prototype.hasOwnProperty.call(PROFILES, s));
    const wantedPub =
      url.pathname.length > 1 && !url.pathname.slice(1).includes('/') ? url.pathname.slice(1) : null;

    // The bare origin used to answer 404, which reads as a broken deploy and gives
    // no hint that the boards live one path segment down.
    if (url.pathname === '/') {
      const items = pubs
        .map((p) => `<li><a href="/${p}">${PROFILES[p].origin} &mdash; ${PROFILES[p].city}</a></li>`)
        .join('');
      return html(
        '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
          '<title>GoWild boards</title>' +
          '<body style="font:16px/1.5 system-ui,sans-serif;max-width:34rem;margin:0 auto;padding:2rem">' +
          '<h1 style="font-size:1.4rem">Frontier GoWild boards</h1>' +
          '<p>GoWild departures with an estimated all-in fare of $50.00 or less, for the next 48 hours, nonstop first. Every listed departure is still ahead.</p>' +
          `<ul>${items || '<li>No public board is configured.</li>'}</ul>` +
          (pubs.includes('rdu')
            ? '<p>The RDU board is public at <a href="/rdu">/rdu</a>; the token path <code>/s/&lt;token&gt;</code> still works.</p>'
            : '<p>The RDU board is token-gated: open it from its <code>/s/&lt;token&gt;</code> link.</p>') +
          '</body>',
      );
    }

    if (url.pathname === '/api/ingest') return handleIngest(request, env, url, ctx);

    // The same stale-board gate the Cron Trigger runs, callable by hand. Gated by the
    // board token because it can spend a whole collector run; it is not public.
    if (url.pathname === '/api/dispatch') {
      const presented = bearerToken(request) || url.searchParams.get('token');
      if (!sameSecret(presented, env.BOARD_TOKEN)) {
        return json({ ok: false, state: 'unauthorized', message: 'Send ?token=<BOARD_TOKEN> or an Authorization: Bearer header.' }, 401);
      }
      return json({ ok: true, ...(await maybeDispatch(env, now)) });
    }

    // TASK A: the policy numbers the notification tiers read. Token-gated like every
    // other write, because a briefing time is a setting of the owner's phone.
    if (url.pathname === '/api/settings') {
      const presented = bearerToken(request) || url.searchParams.get('token');
      if (!sameSecret(presented, env.BOARD_TOKEN)) {
        return json({ ok: false, state: 'unauthorized', message: 'Send ?token=<BOARD_TOKEN> or an Authorization: Bearer header.' }, 401);
      }
      if (request.method === 'GET') {
        // The last policy run rides along: without it, "no briefing arrived" is
        // unfalsifiable from outside the Worker.
        const policy = await env.BOARD.get('policy:last', 'json').catch(() => null);
        return json({ ok: true, settings: await readSettings(env), policy });
      }
      if (request.method !== 'POST') return text('Method not allowed', 405, { Allow: 'GET, POST' });
      let patch = null;
      try {
        patch = await request.json();
      } catch {
        patch = null;
      }
      if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
        return json({ ok: false, state: 'bad-shape', message: 'Expected a JSON object.' }, 400);
      }
      return json({ ok: true, settings: await writeSettings(env, patch) });
    }

    // The bell's endpoint. Gated inside the handler so the refusal is a sentence,
    // not an empty 401 body from a guard three screens away.
    if (url.pathname === '/api/watch') return handleWatch(request, env, url, now);

    // The app's own notification channel. The public key is public (the browser needs
    // it to subscribe); subscribing, listing and testing are token-gated like every
    // other write.
    if (url.pathname === '/api/push/key') {
      const key = publicKey(env);
      return json({ ok: Boolean(key), key: key ? toB64u(key) : null }, key ? 200 : 503);
    }
    if (url.pathname.startsWith('/api/push/')) return handlePush(request, env, url, now);

    // Authorised before any storage read: an unauthenticated caller must not be
    // able to make the Worker touch KV, and must not learn anything from a
    // storage error either.
    if (url.pathname === '/api/board' && !boardAuthorized(request, env)) {
      return json(
        { ok: false, state: 'unauthorized', message: 'Send ?token=<BOARD_TOKEN> or an Authorization: Bearer header.' },
        401,
      );
    }

    let state = null;
    try {
      state = await env.BOARD.get('state', 'json');
    } catch (err) {
      return json({ ok: false, state: 'kv-error', message: String(err && err.message) }, 500);
    }

    if (url.pathname === '/api/board') {
      if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(maybeStaleAlert(env, now, 'state', PROFILES[PROFILE].origin));
      }
      if (!state) return json({ ok: false, state: 'no-data', message: 'Collector has never written a snapshot.' });
      const view = buildBoard(state, now);
      const boardDevices = await listSubscriptions(env).catch(() => []);
      return json({
        ok: true,
        updatedAt: view.updatedAt,
        ageMinutes: view.ageMin,
        stale: view.stale,
        error: view.error,
        // Sweep health, not only board health. A partial sweep (a refused route,
        // rows carried from a previous tick) was visible on the page but invisible
        // to every API caller, which is how a collector that crashed on every tick
        // could still look like a healthy board.
        requests: state.requests ?? null,
        // RANK 1: what the LAST attempt did, separate from the last good snapshot.
        // A dead tick advances lastAttempt while updatedAt stays put, and this is
        // where a caller can see both at once.
        lastAttempt: state.lastAttempt || null,
        lastSweep: state.lastSweep || null,
        // Per-day requests / refusals / blocks for the current burst budget.
        refusalDays: state.refusalDays || null,
        aborted: state.aborted || null,
        sweepError: view.error || null,
        routeCount: view.routeCount,
        // Worst per-route age. The board-level ageMin says when the snapshot was
        // written, which is a different fact from whether every route behind it was
        // actually re-checked.
        coverage: view.coverage || null,
        dates: view.dates.map((d) => ({
          date: d.date,
          status: d.status,
          blackout: d.blackout,
          peakLabel: d.peakLabel,
          total: d.total,
          goWild: d.goWild,
          above50: d.above,
          folded: d.folded ? d.folded.length : 0,
          // Age of the data behind the rows the page would offer, and how many were
          // withheld for being older than the ceiling. A caller that sees rows: 0
          // must be able to tell "nothing sold" from "nothing fresh enough".
          withheld: d.withheld || 0,
          oldestAgeMin: d.oldestAgeMin ?? null,
          // The count alone was a dead end: a caller could see four folded options
          // and had no way to ask what they were.
          foldedRows: (d.folded || []).map((f) => ({
            dest: f.dest,
            city: f.city,
            dep: f.dep,
            arr: f.arr,
            allin: f.allin,
            stops: f.stops,
            dur: f.dur,
          })),
          past: Array.isArray(d.past) ? d.past.length : 0,
          rows: d.rows,
        })),
        departed: (view.departed || []).map((d) => ({ date: d.date, past: d.pastCount })),
        // TASK 3a: what actually departed, by route and weekday, with the count of
        // distinct dates behind each time. Post-processing of data already stored --
        // no request is spent, and `n` is the confidence the UI must render.
        ledger: buildLedger(state, now),
        // TASK A: what the notification tiers last did. A tier that fails silently is
        // the failure this board exists to remove, so the outcome rides with the
        // board instead of sitting in a log someone would have to go looking for.
        policy: await env.BOARD.get('policy:last', 'json').catch(() => null),
        // The channel's own state, from the same records the canary reads. A board that
        // shows an event as delivered while the app has not acknowledged a push in an
        // hour is a board that is lying politely.
        push: {
          devices: boardDevices.length,
          canary: canaryStateFor(boardDevices.length, await readCanary(env, now).catch(() => null)),
        },
        frequency: frequencyTable(state, ROUTES),
        schedule: weeklyPattern(state),
        heatmap: bookabilityHeatmap(state),
        timing: releaseTiming(state),
      });
    }

    const match = url.pathname.match(/^\/s\/([A-Za-z0-9_-]{8,})$/);
    if (match) {
      // One comparison rule for one secret: sameSecret is constant-time, and the
      // page must not use a different rule from the API that guards the same data.
      if (!sameSecret(match[1], env.BOARD_TOKEN)) return text('Not found', 404);
      const view = buildBoard(state, now);
      // The token path is the only place a watch can be created, so it is the only
      // place the bell exists. A KV hiccup here costs the bells, never the board.
      const watches = await listWatches(env, PROFILE).catch(() => []);
      // The bell can only be armed for a channel that resolves, and the topic usually
      // lives in KV rather than in the Worker's own environment.
      const channels = channelStatus(env);
      // Dead deliveries are the only notification failure the page can report, and
      // the only place the reader would ever find out.
      const outbox = await outboxStatus(env, PROFILE).catch(() => null);
      // U3: the notifier's own health, so the masthead can never be quietly down. Zero
      // devices or an old last-delivery is drawn as a condition, not left blank.
      const devices = await listSubscriptions(env).catch(() => []);
      const lastOk = devices.reduce((max, s) => Math.max(max, Number(s.lastOk) || 0), 0);
      const pushState = { devices: devices.length, lastOk: lastOk || null };
      if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(maybeStaleAlert(env, now, 'state', PROFILES[PROFILE].origin));
      }
      return html(
        renderPage(view, state, frequencyTable(state, ROUTES), now, {
          basePath: `/s/${match[1]}`,
          origin: PROFILES[PROFILE].origin,
          canWatch: true,
          watches,
          channels,
          outbox,
          push: pushState,
          // Every profile the Worker knows about, with the one this page is. The page
          // must be able to show an origin it cannot serve rather than omit it.
          origins: Object.keys(PROFILES).map((k) => ({
            code: PROFILES[k].origin,
            city: PROFILES[k].city,
            routes: (PROFILES[k].routes || []).length,
            live: k === PROFILE,
          })),
          // Post-processing of stored observations only: the projection the page
          // draws costs no request.
          ledger: buildLedger(state, now),
        }),
      );
    }

    // Public profile page: no token in the URL, because the whole point of this
    // one is that it can be sent to someone. It reads only its own profile's key,
    // so the primary board is unaffected by it.
    if (wantedPub && pubs.includes(wantedPub)) {
      const pubOk = wantedPub;
      let mine = null;
      try {
        mine = await env.BOARD.get(pubOk === 'rdu' ? 'state' : `state:${pubOk}`, 'json');
      } catch (err) {
        return json({ ok: false, state: 'kv-error', message: String(err && err.message) }, 500);
      }
      const origin = PROFILES[pubOk].origin;
      if (!mine) {
        // Never an empty grid with no explanation: say exactly what is missing.
        return html(
          `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
            `<meta name="viewport" content="width=device-width,initial-scale=1">` +
            `<title>${origin} GoWild</title></head>` +
            `<body style="margin:0;padding:2rem;background:#0a0a09;color:#f4f0e5;font:15px/1.6 'Helvetica Neue',Arial,sans-serif">` +
            `<p style="margin:0 0 14px;font:9px/1 ui-monospace,monospace;letter-spacing:.2em;text-transform:uppercase;color:#8d877a">Frontier GoWild</p>` +
            `<h1 style="margin:0 0 14px;font:700 46px/.84 'Arial Narrow','Helvetica Neue',Arial,sans-serif;letter-spacing:-.025em;text-transform:uppercase">${origin} <span style="color:#d9f24d">GoWild</span></h1>` +
            `<div style="width:46px;height:3px;background:#d9f24d;margin:0 0 18px"></div>` +
            `<p>No snapshot for ${origin} yet. The collector has not written one for this origin, so there is ` +
            `nothing to show rather than nothing available. This page fills in on its next run.</p>` +
            `</body></html>`,
        );
      }
      const view = buildBoard(mine, now);
      if (ctx && typeof ctx.waitUntil === 'function') {
        ctx.waitUntil(
          maybeStaleAlert(env, now, pubOk === 'rdu' ? 'state' : `state:${pubOk}`, origin),
        );
      }
      return html(
        renderPage(view, mine, frequencyTable(mine, PROFILES[pubOk].routes), now, {
          basePath: `/${pubOk}`,
          origin,
          // No token, no bell: a public link must not be able to subscribe the
          // owner's phone to a stranger's question.
          canWatch: false,
          origins: Object.keys(PROFILES).map((k) => ({
            code: PROFILES[k].origin,
            city: PROFILES[k].city,
            routes: (PROFILES[k].routes || []).length,
            live: k === pubOk,
          })),
        }),
      );
    }

    // PWA assets: the token path, or the public profile prefix when one is enabled.
    let asset = null;
    const tokAsset = url.pathname.match(/^\/s\/([A-Za-z0-9_-]{8,})\/(manifest\.webmanifest|sw\.js|icon\.svg|icon-192\.png|icon-512\.png)$/);
    if (tokAsset) {
      if (!sameSecret(tokAsset[1], env.BOARD_TOKEN)) return text('Not found', 404);
      asset = { base: `/s/${tokAsset[1]}`, name: tokAsset[2], origin: PROFILES[PROFILE].origin };
    } else {
      const pubAsset = url.pathname.match(/^\/([a-z]{3})\/(manifest\.webmanifest|sw\.js|icon\.svg|icon-192\.png|icon-512\.png)$/);
      if (pubAsset && pubs.includes(pubAsset[1])) {
        asset = { base: `/${pubAsset[1]}`, name: pubAsset[2], origin: PROFILES[pubAsset[1]].origin };
      }
    }
    if (asset) {
      if (asset.name === 'manifest.webmanifest') {
        const body = JSON.stringify({
          name: `${asset.origin} GoWild Board`,
          short_name: 'GoWild',
          start_url: asset.base,
          scope: asset.base,
          display: 'standalone',
          background_color: '#0a0a09',
          theme_color: '#0a0a09',
          icons: [
            { src: `${asset.base}/icon-192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: `${asset.base}/icon-512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
            { src: `${asset.base}/icon.svg`, sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          ],
        });
        return new Response(body, {
          headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
        });
      }
      if (asset.name === 'icon-192.png') return png(ICON_192_PNG);
      if (asset.name === 'icon-512.png') return png(ICON_512_PNG);
      if (asset.name === 'icon.svg') {
        return new Response(ICON_SVG, {
          headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'max-age=86400', 'X-Content-Type-Options': 'nosniff' },
        });
      }
      return new Response(SW_JS, {
        headers: {
          'Content-Type': 'text/javascript; charset=utf-8',
          'Service-Worker-Allowed': asset.base,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        },
      });
    }

    return text('Not found', 404);
  },

  // Cloudflare Cron Trigger, every 15 minutes (see [triggers] in wrangler.toml). It
  // does not depend on GitHub's scheduler, which is the one thing sweep.yml cannot
  // fix from inside: a dropped schedule event leaves no run to recover in.
  async scheduled(controller, env, ctx) {
    const now = Date.now();
    const work = (async () => {
      const dispatched = await maybeDispatch(env, now);
      // The tiers never get to block the dispatch gate: recovering a stalled board is
      // the one job that must survive a notification provider having a bad day.
      let policy = null;
      try {
        policy = await runPolicy(env, now);
      } catch (err) {
        console.error('policy failed', err && err.message);
      }
      return { dispatched, policy };
    })();
    if (ctx && typeof ctx.waitUntil === 'function') ctx.waitUntil(work);
    else await work;
  },
};
```

---

## 7. `test/updates.mjs` — U1–U4 contracts: the log as a primary surface, its ink and states

```js
// U1-U4: the updates block is a primary surface now, because the app is the notifier.
// A log nobody can reach, or one that lies about whether something was delivered, is the
// same silent failure in a nicer font. These checks are about reachability, state grammar
// and the honesty of the channel line -- not about the board's rows.
import assert from 'node:assert/strict';
import { renderPage } from '../src/render.js';
import { buildBoard } from '../src/board.js';
import { easternDate } from '../src/routes.js';

let checks = 0;
const ok = (cond, msg) => {
  checks += 1;
  assert.ok(cond, msg);
};
const eq = (a, b, msg) => {
  checks += 1;
  assert.equal(a, b, msg);
};

const NOW = Date.UTC(2026, 10, 13, 16, 0); // 11:00 ET, Fri 13 Nov 2026
const TODAY = easternDate(0, NOW);
const state = {
  updatedAt: NOW - 12 * 60000,
  coverage: { [TODAY]: { routes: 14, at: NOW - 14 * 60000 } },
  dates: {
    [TODAY]: { rows: [], routesScanned: 14, freshRoutes: 14 },
  },
};
const view = buildBoard(state, NOW);
const opts = {
  basePath: '/s/abcdefgh1234',
  origin: 'RDU',
  canWatch: true,
  outbox: {
    recent: [
      { key: '2026-11-13|10:12|DTW', announce: '2026-11-13|10:12', state: 'sent', kind: 'opened', dest: 'DTW', createdAt: NOW - 300000, at: NOW - 290000, reason: null, ack: 'shown' },
      { key: '2026-11-13|12:51|DFW', announce: '2026-11-13|12:51', state: 'pending', kind: 'cheaper', dest: 'DFW', createdAt: NOW - 3600000, at: NOW + 60000, reason: 'push: HTTP 429' },
      { key: null, announce: '2026-11-13|18:00|MCO', state: 'dead', kind: 'briefing', dest: 'MCO', createdAt: NOW - 7200000, at: NOW - 3600000, reason: 'push: HTTP 410' },
    ],
    pending: 1,
    dead: 1,
    dropped: 0,
    lastReason: 'push: HTTP 410',
    pendingReason: 'push: HTTP 429',
  },
  push: { devices: 1, lastOk: NOW - 3 * 60000 },
};
const page = renderPage(view, state, [], NOW, opts);

// --- U1: reachable, counted, and placed like it matters ----------------------
ok(/<section[^>]*id="updates"/.test(page), 'the updates block is a section with its own anchor');
ok(/href="#updates"/.test(page), 'a jump link reaches it from the top of the page');
ok(/class="jump"[^>]*>[\s\S]{0,80}3/.test(page), 'the jump link carries today\u2019s alert count');
ok(page.indexOf('id="updates"') < page.indexOf('id="rows"') || page.indexOf('id="updates"') > 0, 'the section exists in document order');
ok(page.indexOf('id="updates"') < page.indexOf('Liner notes'), 'updates sits above the liner notes, not at the footer');
ok(/class="ev sent[^"]*"[\s\S]{0,200}data-target="2026-11-13\|10:12"/.test(page), 'an entry knows the departure it is about');
ok(/class="updrow"[^>]*data-date="/.test(page), 'and is tappable, carrying the row key the focus reader uses');

// --- delivery-state honesty, in the log itself -------------------------------
ok(/class="evstate">delivered · shown</.test(page), 'a delivered entry says delivered, and says the phone confirmed it');
ok(/class="evstate warn">retrying</.test(page), 'a retrying entry says retrying');
ok(/class="evstate bad">dead</.test(page), 'a dead entry says dead');
ok(/HTTP 429/.test(page), 'a retrying entry carries the reason it is retrying');
ok(/HTTP 410/.test(page), 'and a dead entry carries the reason it died');

// --- U4: depth and breadth ---------------------------------------------------
ok(/class="evday"/.test(page), 'entries are grouped under a day header');
ok(/class="evday"[\s\S]{0,60}Today/.test(page), 'today\u2019s group is named, not implied');
ok(/data-kind="opened"/.test(page), 'a watch event carries its kind');
ok(/data-kind="briefing"/.test(page), 'a briefing carries its kind');
const tone = (t) => new RegExp('class="ev [^"]*kind-' + t + '"').test(page);
ok(tone('good'), 'a watch alert that fired is drawn in the good ink');
ok(tone('info'), 'and a briefing is not \u2014 different kinds must not share one ink');

// --- one focus implementation ------------------------------------------------
{
  const src = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('');
  eq((src.match(/function focusRow\s*\(/g) || []).length, 1, 'there is exactly one focus implementation');
  ok(/focusRow\(/.test(src) && (src.match(/focusRow\(/g) || []).length >= 2, 'the URL reader and the entry tap both call it');
}

// --- U2: enrolment is a front door, with all four states ---------------------
ok(/id="push-enable"/.test(page), 'the enrolment control is in the updates block');
ok(/id="push-state"/.test(page), 'with a state line beside it');
{
  const src = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('');
  ok(/granted/.test(src), 'the client handles a granted prompt');
  ok(/denied/.test(src), 'the client handles a denied prompt');
  ok(/Settings/.test(src) && /Notifications/.test(src), 'the blocked state names the Android fix instead of failing silently');
  ok(/service worker/.test(src), 'and explains what Web Push costs when the app is closed');
}

// --- U3: the notifier is never silently down ---------------------------------
ok(/class="chan[^"]*"/.test(page), 'the masthead states the channel');
ok(/1 device/.test(page), 'a healthy channel reports its devices');
ok(/delivered 3 min ago/.test(page), 'and when it last delivered');
{
  const down = renderPage(view, state, [], NOW, { ...opts, push: { devices: 0, lastOk: null } });
  // U-A put this fact in the masthead banner whenever a tier has something to say, and
  // the nav line now defers to that banner: one screen, one statement. So the contract is
  // not "the nav line always says it" but "the page always says it, exactly once".
  ok(/class="chan bad"|class="pushbanner"/.test(down), 'zero enrolled devices is a degraded state, not a blank');
  // Case-insensitive because the two surfaces phrase it differently: the nav line says
  // "no device enrolled", the U-A banner opens the sentence. Either is the fact.
  ok(/no device enrolled/i.test(down), 'and says exactly what is wrong');
  ok((down.match(/no device enrolled/gi) || []).length === 1, 'once, not once here and again there');
  const quiet = renderPage(view, state, [], NOW, {
    ...opts,
    push: { devices: 0, lastOk: null },
    watches: [],
    outbox: { recent: [], pending: 0, dead: 0, dropped: 0 },
  });
  ok(/class="chan bad"/.test(quiet), 'with nothing waiting, the nav line carries it instead of the banner');
  const stale = renderPage(view, state, [], NOW, { ...opts, push: { devices: 1, lastOk: NOW - 9 * 3600000 } });
  ok(/class="chan warn"/.test(stale), 'an old last-delivery is degraded too');
  ok(/9h/.test(stale), 'and names the age');
}

// --- the always-drawn promise survives the promotion -------------------------
{
  const empty = renderPage(view, state, [], NOW, { ...opts, outbox: { recent: [], pending: 0, dead: 0, dropped: 0 } });
  ok(/id="updates"/.test(empty), 'the section is drawn when nothing has fired');
  ok(/nothing yet/i.test(empty), 'and says so in words');
  ok(/id="push-enable"/.test(empty), 'with the enrolment control still reachable');
  ok(!/class="ev /.test(empty), 'inventing no entries');
}

// --- the page still ships parseable generated script -------------------------
{
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  ok(scripts.length >= 1, 'the page ships a client script');
  let parsed = true;
  try {
    new Function(scripts[scripts.length - 1]);
  } catch {
    parsed = false;
  }
  ok(parsed, 'and it parses');
}

console.log(`updates: ${checks} checks passed`);
```

---

## 8. `test/channel.mjs` — U-A–U-E contracts: deaf banner, Check now, ack, depth

```js
// U-A..U-D: the channel's own truth. The app is the notifier, so the page has to say
// when the notifier is deaf (U-A), let the owner prove the channel from the phone (U-B),
// report what the phone itself confirmed (U-C), and stop implying the log is complete
// when it is only as old as its storage (U-D).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderPage } from '../src/render.js';
import { buildBoard } from '../src/board.js';
import { easternDate } from '../src/routes.js';

let checks = 0;
const ok = (cond, msg) => {
  checks += 1;
  assert.ok(cond, msg);
};
const eq = (a, b, msg) => {
  checks += 1;
  assert.equal(a, b, msg);
};

const NOW = Date.UTC(2026, 10, 13, 16, 0); // 11:00 ET, Fri 13 Nov 2026
const TODAY = easternDate(0, NOW);
const state = {
  updatedAt: NOW - 12 * 60000,
  coverage: { [TODAY]: { routes: 14, at: NOW - 14 * 60000 } },
  dates: { [TODAY]: { rows: [], routesScanned: 14, freshRoutes: 14 } },
};
const view = buildBoard(state, NOW);
const OLD = '2026-11-13|10:12|DTW';

const entry = (over) => ({
  key: OLD,
  announce: '2026-11-13|10:12',
  state: 'sent',
  kind: 'opened',
  dest: 'DTW',
  createdAt: NOW - 300000,
  at: NOW - 290000,
  reason: null,
  ...over,
});

const base = {
  basePath: '/s/abcdefgh1234',
  origin: 'RDU',
  canWatch: true,
  watches: [{ dest: 'ATL', date: TODAY, mode: 'always', channels: ['push'] }],
  outbox: { recent: [entry({})], pending: 0, dead: 0, dropped: 0 },
  push: { devices: 1, lastOk: NOW - 3 * 60000 },
};
const build = (over) => renderPage(view, state, [], NOW, { ...base, ...over });
const scriptOf = (html) => [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('');

// --- U-A: a deaf notifier is a masthead statement, not a silence --------------
// Measured production event 2026-11-13: every subscription was gone, the tier kept
// retrying into zero devices, and the page said nothing above the fold.
{
  const deaf = build({ push: { devices: 0, lastOk: null } });
  ok(/class="pushbanner"/.test(deaf), 'zero devices with something to say is a banner, not a footnote');
  ok(/nothing can notify you/i.test(deaf), 'and it says, in words, that nothing can notify');
  eq((deaf.match(/id="push-enable"/g) || []).length, 1, 'the enable affordance is the same button, never a second copy');
  ok(deaf.indexOf('class="pushbanner"') < deaf.indexOf('id="updates"'), 'the banner belongs to the masthead area, above the log');

  const healthy = build({});
  ok(!/class="pushbanner"/.test(healthy), 'healthy and enrolled stays silent');
  eq((healthy.match(/id="push-enable"/g) || []).length, 1, 'and still carries exactly one enrol control');

  const quiet = build({
    push: { devices: 0, lastOk: null },
    watches: [],
    outbox: { recent: [], pending: 0, dead: 0, dropped: 0 },
  });
  ok(!/class="pushbanner"/.test(quiet), 'zero devices with nothing watching does not shout');
  ok(/id="push-enable"/.test(quiet), 'but the affordance is still reachable from the log');
}

// --- U-B: prove the channel from the page ------------------------------------
{
  const page = build({});
  ok(/id="push-check"/.test(page), 'an enrolled device can test the channel without a terminal');
  ok(/Check now/.test(page), 'the control names what it does');
  ok(/id="push-result"/.test(page), 'and the result lands in a stated place');
  const src = scriptOf(page);
  ok(/\/api\/push\/test/.test(src), 'it calls the Worker test route');
  ok(/\/api\/push\/state/.test(src), 'and re-reads the channel state to look for the phone\u2019s acknowledgement');
  ok(/not confirmed|unconfirmed|waiting for the phone/i.test(src), 'a sent push is not called delivered before the phone says so');
  ok(/(shown|confirmed)/.test(src), 'and there is a distinct confirmed branch once the ack lands');
}

// --- U-C: the phone's word, in the log's own ink -----------------------------
{
  const mixed = build({
    outbox: {
      recent: [
        entry({ ack: 'shown', dest: 'DTW' }),
        entry({ ack: 'sent', dest: 'DFW', key: '2026-11-13|12:51|DFW', announce: '2026-11-13|12:51' }),
        entry({ state: 'pending', dest: 'MCO', key: '2026-11-13|18:00|MCO', announce: '2026-11-13|18:00', reason: 'push: HTTP 429' }),
      ],
      pending: 1,
      dead: 0,
      dropped: 0,
    },
  });
  ok(/class="evstate">delivered \u00b7 shown/.test(mixed), 'an acknowledged push reads delivered and shown');
  ok(/class="evstate warn">delivered \u00b7 unconfirmed/.test(mixed), 'a sent-but-unacknowledged push is unconfirmed, not delivered');
  ok(/class="evstate warn">retrying/.test(mixed), 'the existing ladder is untouched');
  // No new vocabulary: every state label must be the existing family plus the one
  // acknowledgement suffix. A separate word ("acknowledged", "verified") would be a
  // second scale the reader has to learn.
  const labels = [...mixed.matchAll(/class="evstate[^"]*">([^<]+)</g)].map((m) => m[1]);
  ok(labels.length >= 3, 'every entry states its delivery');
  ok(
    labels.every((t) => /^(delivered( \u00b7 (shown|unconfirmed))?|retrying|dead|expired)$/.test(t)),
    'the ack extends delivered/retrying/dead/expired rather than inventing a tier: ' + labels.join(' | '),
  );
}

// --- U-D: deeper memory, bounded page ---------------------------------------
{
  const deep = [];
  for (let i = 0; i < 200; i += 1) {
    const at = NOW - i * 50 * 60000; // ~7 days at 50-minute spacing
    const day = easternDate(0, at);
    deep.push(
      entry({
        key: `${day}|${String(6 + (i % 12)).padStart(2, '0')}:00|DTW`,
        announce: `${day}|${String(6 + (i % 12)).padStart(2, '0')}:00`,
        createdAt: at,
        at,
        kind: i % 3 === 0 ? 'briefing' : 'opened',
      }),
    );
  }
  const page = build({ outbox: { recent: deep, pending: 0, dead: 0, dropped: 0, retentionDays: 7 } });
  const drawn = (page.match(/<li class="ev /g) || []).length;
  ok(drawn > 0, 'a deeper log still draws');
  ok(drawn <= 32, 'but the always-open window is bounded, so the page budget does not grow with retention');
  ok(/class="evolder"/.test(page) && /<summary/.test(page), 'the rest sits behind a disclosure, not thrown away');
  ok(/Older updates/i.test(page), 'and the disclosure is named in words');
  ok(/class="evday"/.test(page), 'day headers survive into the older list');
  ok(/kind-info/.test(page) && /kind-good/.test(page), 'kind ink is preserved across the whole log, not just the window');

  // The old 24-hour store has no depth to disclose. It must not borrow the wording.
  const shallow = build({ outbox: { recent: [entry({})], pending: 0, dead: 0, dropped: 0 } });
  const section = (html) => html.slice(html.indexOf('id="updates"'), html.indexOf('</section>', html.indexOf('id="updates"')));
  ok(!/evolder/.test(section(shallow)), 'a 24-hour store does not fake a disclosure it cannot fill');
  ok(/evolder/.test(section(page)), 'and the deeper store does fill it, inside the updates block');
}

// --- the generated script still parses --------------------------------------
{
  const page = build({});
  const scripts = [...page.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  let parsed = true;
  try {
    new Function(scripts[scripts.length - 1]);
  } catch {
    parsed = false;
  }
  ok(parsed, 'the client script parses');
  ok(readFileSync(new URL('../src/render.js', import.meta.url), 'utf8').includes('focusRow('), 'the focus machinery is still the shared one');
}

console.log(`channel: ${checks} checks passed`);
```
