// RANK 2: the observation log is the only store that grows with time, so its
// failures are permanent ones. Four of them are silent by nature and are what this
// suite exists to make loud:
//
//   1. The snapshot is digest-gated, so a quiet board writes nothing. If the log
//      inherited that gate, "still there, still no GoWild" would vanish and every
//      projection would divide by a denominator that only counts change.
//   2. A sentinel is not a price. `goWildFare: -1` reaching the log as a fare would
//      be the same defect as `$0.01` on the page (FAILURES F8), one layer down.
//   3. An unparseable clock must be a MISSING observation, never midnight.
//   4. A log key that grows past its cap must refuse the write and say so, because
//      a silent truncation is indistinguishable from a quiet week.
//
// No KV is touched: the fake below is the contract, and the real namespace is only
// ever a get/put/delete/list surface.
import assert from 'node:assert/strict';
import {
  OBS_PREFIX,
  OBS_TTL_MS,
  appendObservations,
  isoWeekOf,
  logStatus,
  makeRow,
  obsKey,
  readObservations,
} from '../src/obslog.mjs';

let checks = 0;
function ok(cond, msg) {
  checks += 1;
  assert.ok(cond, msg);
}

function memoryKV(seed = {}) {
  const store = new Map(Object.entries(seed));
  return {
    store,
    async get(key) {
      return store.has(key) ? store.get(key) : null;
    },
    async put(key, value) {
      store.set(key, String(value));
    },
    async delete(key) {
      store.delete(key);
    },
    async list({ prefix = '' } = {}) {
      return { keys: [...store.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true };
    },
  };
}

const HOUR = 3600 * 1000;
const DAY = 24 * HOUR;
// 2026-11-13 12:00 ET (EST, UTC-5) — a fixed clock so the week arithmetic is not
// the thing under test.
const NOW = Date.UTC(2026, 10, 13, 17, 0, 0);

// --- 1. the row, and the sentinel -------------------------------------------

const base = {
  route: 'atl',
  date: '2026-11-18',
  dep: '2026-11-18 16:48:00',
  at: NOW,
  gw: 25.21,
  std: 89,
  seats: '3 Seats Left!',
  tier: 'B',
  carried: 0,
};

const row = makeRow(base);
ok(row && row.r === 'ATL', 'a lower-case route is normalised to an IATA code');
ok(row.t === '16:48', 'the departure clock is the slot identity, HH:MM');
ok(row.gw === 25.21 && row.std === 89, 'a real fare survives as a number');
ok(row.k === 'B' && row.c === 0, 'tier and carried provenance are kept');
ok(row.o === NOW, 'the observation time is the row clock');

const sentinel = makeRow({ ...base, gw: -1 });
ok(sentinel && sentinel.gw === null, 'goWildFare -1 becomes null, never a price');

const zero = makeRow({ ...base, gw: 0 });
ok(zero && zero.gw === null, 'a zero fare is not a fare either');

const nan = makeRow({ ...base, gw: Number.NaN, std: 'cheap' });
ok(nan && nan.gw === null && nan.std === null, 'a non-numeric fare is a missing sample, not NaN');

const missing = makeRow({ ...base, gw: null });
ok(missing && missing.gw === null, 'null stays null: the departure existed, GoWild did not');

// --- 2. what is not a row ----------------------------------------------------

ok(makeRow({ ...base, route: 'AT' }) === null, 'a two-letter route is not a route');
ok(makeRow({ ...base, date: '2026-13-01' }) === null, 'an impossible date is not a date');
ok(makeRow({ ...base, date: '18/11/2026' }) === null, 'a non-ISO date is not a date');
const noClock = makeRow({ ...base, dep: 'garbage' });
ok(noClock === null, 'an unparseable clock is a missing observation, never midnight');
const badClock = makeRow({ ...base, dep: '25:61' });
ok(badClock === null, 'an impossible clock is refused, not clamped');
const noAt = makeRow({ ...base, at: 0 });
ok(noAt === null, 'a row with no observation time cannot be aged or pruned');
const badTier = makeRow({ ...base, tier: 'C' });
ok(badTier === null, 'a tier outside A/B is a schema error, not a guess');

// --- 3. the week key is Eastern, not UTC ------------------------------------

// 2026-11-13 03:00Z is 2026-11-12 22:00 ET — the previous civil day, the same
// week, but the *date* must be the Eastern one for the retention window to line
// up with the board's own calendar.
ok(isoWeekOf(Date.UTC(2026, 10, 13, 3, 0, 0)) === '2026-W46', 'a late-UTC instant lands in the Eastern ISO week');
ok(obsKey(NOW) === `${OBS_PREFIX}2026-W46`, 'the key is the prefixed ISO week of the observation');
// Sun 2026-11-15 23:30 ET is still week 46; Mon 2026-11-16 00:30 ET starts 47.
ok(isoWeekOf(Date.UTC(2026, 10, 16, 4, 30, 0)) === '2026-W46', 'Sunday 23:30 ET is the end of week 46');
ok(isoWeekOf(Date.UTC(2026, 10, 16, 5, 30, 0)) === '2026-W47', 'Monday 00:30 ET starts week 47');

// --- 4. the digest does not gate the log ------------------------------------

{
  const kv = memoryKV();
  const once = await appendObservations({ BOARD: kv }, [row], NOW);
  ok(once.appended === 1, 'the first observation is appended');
  // The identical row, one sweep later. The snapshot would see the same digest and
  // write nothing; the log must record that we looked again.
  const twice = await appendObservations({ BOARD: kv }, [{ ...row, o: NOW + HOUR }], NOW + HOUR);
  ok(twice.appended === 1, 'an identical second sweep still appends: the digest does not gate the log');
  const stored = JSON.parse(kv.store.get(obsKey(NOW)));
  ok(stored.length === 2, 'both sightings are kept, not folded');
  ok(stored[1].o - stored[0].o === HOUR, 'the second row keeps its own observation time');
}

// --- 5. invalid rows are dropped and counted, never written -----------------

{
  const kv = memoryKV();
  const res = await appendObservations({ BOARD: kv }, [row, { ...base, dep: 'nope' }], NOW);
  ok(res.appended === 1, 'a valid row is written');
  ok(res.rejected === 1, 'an invalid row is counted as rejected, not silently skipped');
  ok(JSON.parse(kv.store.get(obsKey(NOW))).length === 1, 'the rejected row is not in storage');
}

// --- 6. retention, pruned on write ------------------------------------------

{
  const kv = memoryKV();
  const old = { ...row, o: NOW - 31 * DAY };
  await appendObservations({ BOARD: kv }, [old], NOW - 31 * DAY);
  ok(JSON.parse(kv.store.get(obsKey(old.o))).length === 1, 'the old row was written when it was new');
  const res = await appendObservations({ BOARD: kv }, [row], NOW);
  ok(res.pruned >= 1, 'a row older than 30 days is pruned on write');
  const remaining = await readObservations({ BOARD: kv }, { now: NOW });
  ok(remaining.every((r) => r.o >= NOW - OBS_TTL_MS), 'nothing past the TTL survives a read');
}

// --- 7. an expired week key is removed, but a live one never ----------------

{
  const kv = memoryKV();
  const ancient = NOW - 40 * DAY;
  await appendObservations({ BOARD: kv }, [{ ...row, o: ancient }], ancient);
  const ancientKey = obsKey(ancient);
  ok(kv.store.has(ancientKey), 'the ancient week has its own key');
  await appendObservations({ BOARD: kv }, [row], NOW);
  ok(!kv.store.has(ancientKey), 'a week key expired past the TTL is deleted');
  ok(kv.store.has(obsKey(NOW)), 'the live week key is untouched');
}

// --- 8. the cap refuses and says so -----------------------------------------

{
  const kv = memoryKV();
  await appendObservations({ BOARD: kv }, [row], NOW);
  const before = kv.store.get(obsKey(NOW));
  let threw = null;
  try {
    await appendObservations({ BOARD: kv }, [{ ...row, o: NOW + HOUR }], NOW + HOUR, { maxKeyBytes: 100 });
  } catch (err) {
    threw = err;
  }
  ok(threw && threw.code === 'OBS_KEY_TOO_LARGE', 'a key past the cap refuses the write with a named error');
  ok(/obs:2026-W46/.test(String(threw && threw.message)), 'the error names the key, so a human can act on it');
  ok(kv.store.get(obsKey(NOW)) === before, 'the stored value is unchanged when the write is refused');
}

// --- 9. reads: since, route, order -----------------------------------------

{
  const kv = memoryKV();
  await appendObservations(
    { BOARD: kv },
    [
      { ...row, o: NOW - 3 * DAY },
      { ...row, o: NOW - 1 * DAY, r: 'CLE' },
      { ...row, o: NOW, r: 'CLE', gw: null },
    ],
    NOW,
  );
  const all = await readObservations({ BOARD: kv }, { now: NOW });
  ok(all.length === 3, 'every row inside the TTL is read back');
  ok(all[0].o < all[all.length - 1].o, 'rows come back oldest first, so a median lead has an order');
  const cle = await readObservations({ BOARD: kv }, { now: NOW, route: 'CLE' });
  ok(cle.length === 2 && cle.every((r) => r.r === 'CLE'), 'a route filter returns only that route');
  const recent = await readObservations({ BOARD: kv }, { now: NOW, since: NOW - 2 * DAY });
  ok(recent.length === 2, 'a since filter drops older sightings');
  const empty = await readObservations({ BOARD: memoryKV() }, { now: NOW });
  ok(Array.isArray(empty) && empty.length === 0, 'an empty log reads as an empty list, not a crash');
}

// --- 10. status is the rollback's instrument --------------------------------

{
  const kv = memoryKV();
  await appendObservations({ BOARD: kv }, [row, { ...row, r: 'CLE' }], NOW);
  const status = await logStatus({ BOARD: kv }, NOW);
  ok(status.rows === 2, 'status counts rows');
  ok(status.bytes > 0, 'status measures bytes, which is what the 5 MB rollback reads');
  ok(status.weeks === 1, 'status counts week shards');
  ok(status.newest === NOW, 'status reports the newest observation, so a stale projection is visible');
  const none = await logStatus({ BOARD: memoryKV() }, NOW);
  ok(none.rows === 0 && none.newest === null, 'an empty log reports zero rows and no newest, never a fake clock');
  ok(none.bytes === 0 && none.weeks === 0, 'an empty log reports zero bytes and zero weeks');
}

// --- 11. no KV, no throw ----------------------------------------------------

{
  const res = await appendObservations({}, [row], NOW).catch((err) => ({ err }));
  ok(res && res.err, 'appending without a namespace fails loudly rather than pretending to store');
  const rows = await readObservations({}, { now: NOW });
  ok(Array.isArray(rows) && rows.length === 0, 'reading without a namespace is an empty log, not a crash');
}

console.log(`obslog: ${checks} checks passed`);
