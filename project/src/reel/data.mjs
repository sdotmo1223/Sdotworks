// One dataset, eleven faces.
//
// The reel exists to compare *structures*, so every variant must read the same
// facts. Three sources, and the line between them is the whole point:
//
//   live      a fare this sweep actually saw. Estimated all-in, never verified.
//   observed  a departure time the collector has seen on that weekday before, with
//             the number of distinct dates behind it (ledger.mjs). Not a prediction:
//             a count of what already happened.
//   nothing   no observation. Drawn as a dash, because an omitted cell reads as zero.
//
// There is no score anywhere in this file. A 0-100 number would be the fare problem
// again in a new costume: a figure with no denominator presented as a fact.
import { easternDate } from '../routes.js';
import { buildLedger, projectLeg, WEEKDAYS } from '../ledger.mjs';
import { releaseTiming } from '../timing.mjs';

export const DOW3 = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];

function addDays(iso, n) {
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(Date.UTC(y, m - 1, d) + n * 86400000).toISOString().slice(0, 10);
}

function dowOf(iso) {
  const [y, m, d] = String(iso).split('-').map(Number);
  if (!y || !m || !d) return 0;
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

// A departure clock as HH:MM, or '' — never midnight for garbage.
export function clock(dep) {
  const m = /(\d{1,2}):(\d{2})/.exec(String(dep == null ? '' : dep));
  if (!m) return '';
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return '';
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

export function reelData({ view, state, now, log, routes }) {
  const today = easternDate(0, now);
  const tomorrow = addDays(today, 1);
  const ledger = buildLedger(state, now);
  const timing = releaseTiming(state);
  const byDate = new Map((view && view.dates ? view.dates : []).map((d) => [d.date, d]));

  // Route list: the profile's routes, plus any destination the board happens to hold
  // (a route can be dropped from a profile and still be in the history window).
  const codes = [];
  const cities = new Map();
  for (const r of routes || []) {
    // The profile lists routes as { code, city }; a snapshot row calls it `dest`. Two
    // words for one thing is how a page silently renders five of fourteen routes.
    const code = String(r && (r.code || r.dest) ? r.code || r.dest : r).toUpperCase();
    if (/^[A-Z]{3}$/.test(code) && !codes.includes(code)) {
      codes.push(code);
      if (r && r.city) cities.set(code, r.city);
    }
  }
  for (const d of view && view.dates ? view.dates : []) {
    for (const row of d.rows || []) {
      const code = String(row.dest || '').toUpperCase();
      if (/^[A-Z]{3}$/.test(code) && !codes.includes(code)) codes.push(code);
    }
  }

  const rowsByDest = new Map();
  for (const d of view && view.dates ? view.dates : []) {
    for (const row of d.rows || []) {
      const code = String(row.dest || '').toUpperCase();
      if (!rowsByDest.has(code)) rowsByDest.set(code, []);
      rowsByDest.get(code).push(row);
    }
  }

  const days = [];
  for (let i = 0; i < 7; i += 1) {
    const date = addDays(today, i);
    const dow = dowOf(date);
    const live = byDate.get(date);
    const slots = [];
    for (const code of codes) {
      const leg = projectLeg(ledger, code, dow);
      if (leg) slots.push(leg);
    }
    const known = slots.filter((s) => s.confidence === 'established').length;
    days.push({
      date,
      dow,
      dow3: DOW3[dow],
      day: Number(String(date).slice(8, 10)),
      isLive: Boolean(live),
      rows: live ? live.rows || [] : [],
      fares: live ? (live.rows || []).length : 0,
      slots,
      slotCount: slots.length,
      established: known,
      // Words, not a percentage: what the day's evidence supports.
      band: !slots.length ? 'none' : known >= 6 ? 'established' : known >= 2 ? 'repeated' : 'thin',
      note: !live ? `schedule only · ${slots.length} observed slot${slots.length === 1 ? '' : 's'}` : '',
      status: live ? live.status : 'uncollected',
    });
  }

  // Alert log, plus its own arithmetic so no page has to invent a count.
  const recent = (log && Array.isArray(log.recent) ? log.recent : []).slice();
  const groups = new Map();
  for (const e of recent) {
    const day = easternDate(0, Number(e.at) || now);
    const k = `${day}|${e.dest}|${e.kind}|${e.state}`;
    let g = groups.get(k);
    if (!g) {
      g = { day, dest: e.dest, kind: e.kind, state: e.state, n: 0, at: e.at, acked: true };
      groups.set(k, g);
    }
    g.n += 1;
    if (e.ack !== 'shown') g.acked = false;
    if (Number(e.at) > Number(g.at)) g.at = e.at;
  }

  return {
    now,
    today,
    tomorrow,
    origin: (view && view.origin) || 'RDU',
    ageMin: view ? view.ageMin : null,
    stale: Boolean(view && view.stale),
    error: (view && view.error) || null,
    routeCount: view ? view.routeCount : codes.length,
    dates: (view && view.dates) || [],
    days,
    weekFares: days.reduce((n, d) => n + d.fares, 0),
    weekSlots: days.reduce((n, d) => n + d.slotCount, 0),
    routes: codes.map((code) => {
      const rows = rowsByDest.get(code) || [];
      const r = ledger.routes[code] || null;
      return {
        dest: code,
        city: (rows[0] && rows[0].city) || cities.get(code) || '',
        rows,
        cheapest: rows.length ? Math.min(...rows.map((x) => Number(x.allin)).filter(Number.isFinite)) : null,
        observations: r ? r.observations : 0,
        byDow: r ? r.byDow : {},
      };
    }),
    log: {
      recent,
      groups: [...groups.values()],
      pending: (log && log.pending) || 0,
      dead: (log && log.dead) || 0,
      lastReason: (log && log.lastReason) || null,
    },
    timing,
    cold: !(state && state.history && state.history.length),
    ledgerDays: ledger.windowDays,
    ledgerSince: ledger.since,
  };
}

// The one phrase every page may print about a slot, so eleven pages cannot describe
// the same evidence three different ways.
export function slotPhrase(slot) {
  if (!slot) return 'no observation yet';
  const n = slot.n;
  return `${slot.weekday} ${slot.dep}, seen ${n} time${n === 1 ? '' : 's'}`;
}

export { projectLeg, WEEKDAYS };
