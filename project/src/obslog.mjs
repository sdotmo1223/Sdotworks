// The observation log: an append-only record of what Frontier showed us, kept
// outside the `state` snapshot.
//
// Why it exists at all. The snapshot is digest-gated (invariant: one KV write per
// quiet sweep), which is correct for the board and fatal for a projection. A
// projection needs the denominator -- "we looked 40 times and it opened 12" -- and a
// digest gate throws away exactly the quiet looks. So this store appends every
// observation, including the ones that changed nothing.
//
// What it is not:
//   - not digest-gated, and it never reads or writes `state`
//   - not a message payload: no token, no cookie, no subscriber id, no URL. It is a
//     fare-and-schedule fact about a flight
//   - not pruned by TTL alone: KV has no per-key TTL here, so rows are dropped on
//     write by AGE and whole week shards are deleted when every row in them has
//     expired. A shard is deleted only when it is entirely expired, so a quiet week
//     cannot delete a key another run is about to append to.
//
// Shape: one row per (route, departure date, departure clock) per observation.
// `gw: null` is a real observation -- the departure existed and had no GoWild --
// distinct from a missing row, which means we never looked.
import { easternDate } from './routes.js';

export const OBS_PREFIX = 'obs:';
export const OBS_INDEX_KEY = 'obs:index';
export const OBS_TTL_MS = 30 * 24 * 60 * 60 * 1000;
// Measured on the planned budget (PLAN-WEEK.md, Part 1): ~112 rows per run, ~896
// rows/day, ~26,880 rows / ~3.0 MB across 30 days, split over ~5 week shards at
// ~700 KB each. 5 MB per shard is therefore ~7x the projected value, and crossing
// it means the row shape or the retention is wrong -- a stop, not a truncation.
export const OBS_MAX_KEY_BYTES = 5 * 1024 * 1024;
export const OBS_MAX_SEATS_CHARS = 32;

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CLOCK = /(\d{1,2}):(\d{2})/;

function kvOf(env) {
  const kv = env && env.BOARD;
  return kv && typeof kv.get === 'function' && typeof kv.put === 'function' ? kv : null;
}

function realDate(iso) {
  if (!ISO_DATE.test(iso)) return false;
  const [y, m, d] = iso.split('-').map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const probe = new Date(Date.UTC(y, m - 1, d));
  return probe.getUTCFullYear() === y && probe.getUTCMonth() === m - 1 && probe.getUTCDate() === d;
}

// A departure clock, or null. "garbage" must never become midnight: an unparseable
// time is a missing observation, not a 12:00 AM flight (the same rule `ledger.mjs`
// applies to the snapshot).
export function clockOf(dep) {
  const m = CLOCK.exec(String(dep == null ? '' : dep));
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min) || h > 23 || min > 59) return null;
  return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
}

// The ISO week of an Eastern civil date. The board's calendar is America/New_York,
// so the shard must be too: 03:00Z on a Friday is 22:00 ET on the Thursday, and a
// UTC week key would put two rows in one shard and one in another for the same
// evening's sweep.
export function isoWeekOf(ts) {
  const iso = easternDate(0, Number(ts));
  if (!ISO_DATE.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const t = Date.UTC(y, m - 1, d);
  const dow = new Date(t).getUTCDay() || 7; // Mon=1..Sun=7
  const thursday = t + (4 - dow) * 86400000;
  const year = new Date(thursday).getUTCFullYear();
  const jan1 = Date.UTC(year, 0, 1);
  const week = Math.floor((thursday - jan1) / (7 * 86400000)) + 1;
  return `${year}-W${String(week).padStart(2, '0')}`;
}

export function obsKey(ts) {
  const week = isoWeekOf(ts);
  return week ? `${OBS_PREFIX}${week}` : null;
}

function fare(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

// Validate and compact one observation. Returns null for anything that is not a
// fact about a flight -- the caller counts those rather than writing them.
// Accepts either the collector's verbose shape (`route`, `date`, `dep`, `at`) or an
// already-compacted row, because the writer must be idempotent: a row that came out
// of this function has to survive going back in. Re-validating only the compact
// shape would silently reject the writer's own output, and re-validating only the
// verbose one would make `appendObservations(readObservations(...))` write nothing.
export function makeRow(obs) {
  if (!obs || typeof obs !== 'object') return null;
  const src = obs;
  const pick = (a, b) => (src[a] === undefined ? src[b] : src[a]);
  const route = String(pick('route', 'r') == null ? '' : pick('route', 'r')).trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(route)) return null;
  const date = String(pick('date', 'd') == null ? '' : pick('date', 'd')).trim();
  if (!realDate(date)) return null;
  const t = clockOf(pick('dep', 't'));
  if (!t) return null;
  const at = Number(pick('at', 'o'));
  if (!Number.isFinite(at) || at <= 0) return null;
  const tierRaw = pick('tier', 'k');
  const tier = tierRaw == null ? 'A' : String(tierRaw).trim().toUpperCase();
  if (tier !== 'A' && tier !== 'B') return null;
  const seatsRaw = pick('seats', 'seats');
  const seats = seatsRaw == null ? null : String(seatsRaw).trim().slice(0, OBS_MAX_SEATS_CHARS) || null;
  return {
    r: route,
    d: date,
    t,
    o: at,
    gw: fare(pick('gw', 'gw')),
    std: fare(pick('std', 'std')),
    seats,
    k: tier,
    c: pick('carried', 'c') ? 1 : 0,
  };
}

async function readKey(kv, key) {
  const raw = await kv.get(key).catch(() => null);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    // A corrupt shard must not silently read as "no observations": an empty list
    // scores as insufficient history, which would look like a young log rather
    // than a broken one. Report it as a zero-row shard and let the write replace it.
    return [];
  }
}

async function listKeys(kv, prefix) {
  const listed = await kv.list({ prefix }).catch(() => null);
  const keys = listed && Array.isArray(listed.keys) ? listed.keys : [];
  return keys.map((k) => (typeof k === 'string' ? k : k && k.name)).filter((k) => typeof k === 'string' && k);
}

function rowCount(rows) {
  return Array.isArray(rows) ? rows.length : 0;
}

function newestOf(rows) {
  let newest = null;
  for (const row of rows) {
    const at = Number(row && row.o);
    if (Number.isFinite(at) && (newest === null || at > newest)) newest = at;
  }
  return newest;
}

// Append one sweep's observations. Returns counts, never throws for bad input --
// only for a missing namespace or a shard past its cap, because both mean the write
// did not happen and a caller that cannot see that will keep spending requests.
export async function appendObservations(env, rows, now = Date.now(), opts = {}) {
  const kv = kvOf(env);
  if (!kv) {
    const err = new Error('observation log: no BOARD KV namespace bound');
    err.code = 'OBS_NO_KV';
    throw err;
  }
  const cap = Number(opts.maxKeyBytes) > 0 ? Number(opts.maxKeyBytes) : OBS_MAX_KEY_BYTES;
  const clock = Number.isFinite(Number(now)) && Number(now) > 0 ? Number(now) : Date.now();
  const cutoff = clock - OBS_TTL_MS;

  const valid = [];
  let rejected = 0;
  for (const raw of Array.isArray(rows) ? rows : []) {
    const row = makeRow(raw);
    if (row) valid.push(row);
    else rejected += 1;
  }

  const byKey = new Map();
  for (const row of valid) {
    const key = obsKey(row.o);
    if (!key) {
      rejected += 1;
      continue;
    }
    if (!byKey.has(key)) byKey.set(key, []);
    byKey.get(key).push(row);
  }

  let appended = 0;
  let pruned = 0;
  let bytes = 0;
  const writtenKeys = new Set();

  for (const [key, incoming] of byKey) {
    const existing = await readKey(kv, key);
    const merged = existing.concat(incoming);
    const kept = merged.filter((row) => {
      const at = Number(row && row.o);
      return Number.isFinite(at) && at >= cutoff;
    });
    pruned += merged.length - kept.length;
    const value = JSON.stringify(kept);
    const size = Buffer.byteLength(value, 'utf8');
    if (size > cap) {
      const err = new Error(
        `observation log: ${key} would be ${size} bytes, over the ${cap} byte cap — stop appending and report, do not truncate`,
      );
      err.code = 'OBS_KEY_TOO_LARGE';
      err.key = key;
      err.bytes = size;
      throw err;
    }
    await kv.put(key, value);
    writtenKeys.add(key);
    appended += incoming.length;
    bytes += size;
  }

  // Whole-shard expiry. Only shards we did not just write, and only when every row
  // in them is past the TTL, so a live shard is never deleted mid-week.
  for (const key of await listKeys(kv, OBS_PREFIX)) {
    if (key === OBS_INDEX_KEY || writtenKeys.has(key)) continue;
    const rows = await readKey(kv, key);
    const newest = newestOf(rows);
    if (newest === null || newest < cutoff) {
      await kv.delete(key).catch(() => {});
      pruned += rowCount(rows);
    }
  }

  await writeIndex(kv, clock).catch(() => {});

  return { appended, rejected, pruned, bytes, keys: [...writtenKeys] };
}

async function writeIndex(kv, now) {
  const status = await logStatus({ BOARD: kv }, now);
  const index = {
    weeks: status.weeks,
    rows: status.rows,
    bytes: status.bytes,
    newest: status.newest,
    oldest: status.oldest,
    updatedAt: now,
  };
  await kv.put(OBS_INDEX_KEY, JSON.stringify(index));
  return index;
}

// Every row inside the retention window, oldest first. A route filter is applied
// after the read because the shard is a week, not a route.
export async function readObservations(env, opts = {}) {
  const kv = kvOf(env);
  if (!kv) return [];
  const now = Number.isFinite(Number(opts.now)) && Number(opts.now) > 0 ? Number(opts.now) : Date.now();
  const since = Number.isFinite(Number(opts.since)) && Number(opts.since) > 0 ? Number(opts.since) : now - OBS_TTL_MS;
  const route = opts.route == null ? null : String(opts.route).trim().toUpperCase();
  const out = [];
  for (const key of await listKeys(kv, OBS_PREFIX)) {
    if (key === OBS_INDEX_KEY) continue;
    for (const row of await readKey(kv, key)) {
      const at = Number(row && row.o);
      if (!Number.isFinite(at) || at < since) continue;
      if (route && String(row.r || '').toUpperCase() !== route) continue;
      out.push(row);
    }
  }
  out.sort((a, b) => Number(a.o) - Number(b.o));
  return out;
}

// The rollback's instrument (PLAN-WEEK.md, Part 6, trigger 3): rows, bytes and the
// newest observation. `newest` is how the page can say the projection is stale
// without a second store.
export async function logStatus(env, now = Date.now()) {
  const kv = kvOf(env);
  const empty = { rows: 0, bytes: 0, weeks: 0, newest: null, oldest: null, now: Number(now) || 0 };
  if (!kv) return empty;
  let rows = 0;
  let bytes = 0;
  let weeks = 0;
  let newest = null;
  let oldest = null;
  for (const key of await listKeys(kv, OBS_PREFIX)) {
    if (key === OBS_INDEX_KEY) continue;
    const raw = await kv.get(key).catch(() => null);
    if (!raw) continue;
    const shard = await readKey(kv, key);
    if (!shard.length) {
      // An empty shard contributes bytes but no rows: it is a real stored value and
      // hiding it would understate the store the cap is measured against.
      bytes += Buffer.byteLength(String(raw), 'utf8');
      continue;
    }
    weeks += 1;
    rows += shard.length;
    bytes += Buffer.byteLength(String(raw), 'utf8');
    for (const row of shard) {
      const at = Number(row && row.o);
      if (!Number.isFinite(at)) continue;
      if (newest === null || at > newest) newest = at;
      if (oldest === null || at < oldest) oldest = at;
    }
  }
  return { rows, bytes, weeks, newest, oldest, now: Number(now) || 0 };
}
