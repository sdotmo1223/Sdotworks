// The reel: eleven structures over one dataset.
//
// The gates here are the invariants the drafts broke, applied to every variant at
// once rather than to whichever page was open when someone remembered:
//   - no invented money (every dollar figure must be one the fixture holds);
//   - no percentage standing in for evidence;
//   - no undefined, NaN or [object Object] reaching the reader;
//   - every emitted script parses, because a page that renders and ships dead
//     JavaScript is the failure this repo already paid for once.
import assert from 'node:assert';
import { buildBoard } from '../src/board.js';
import { renderPage } from '../src/render.js';
import { reelData } from '../src/reel/data.mjs';
import { REEL, reelShell, reelVariant } from '../src/reel/index.mjs';

const ok = (cond, msg) => assert.ok(Boolean(cond), msg);
const eq = (a, b, msg) => assert.strictEqual(a, b, msg);

const NOW = Date.UTC(2026, 10, 13, 16, 0);
const D0 = '2026-11-13';
const D1 = '2026-11-14';
const fl = (o = {}) => ({
  dest: 'DTW',
  city: 'Detroit',
  date: D0,
  dep: `${D0}T20:12:00`,
  arr: `${D0}T22:07:00`,
  stops: 'nonstop',
  nonstop: true,
  dur: '1 hrs 55 min',
  seats: 3,
  allin: 15.41,
  goWild: true,
  ...o,
});
const at = NOW - 6 * 60000;
const state = {
  updatedAt: at,
  routeCount: 14,
  sweeps: [
    { date: D0, dest: 'DTW', ok: true, blocked: false, at, flights: [fl(), fl({ dest: 'MCO', city: 'Orlando', allin: 25.21, seats: 0 })] },
    { date: D1, dest: 'DTW', ok: true, blocked: false, at, flights: [fl({ date: D1, dep: `${D1}T09:20:00`, arr: `${D1}T11:15:00`, allin: 22.1 })] },
    { date: D0, dest: 'MCO', ok: true, blocked: false, at, flights: [] },
    { date: D1, dest: 'MCO', ok: true, blocked: false, at, flights: [] },
  ],
  coverage: { DTW: { lastOkAt: at }, MCO: { lastOkAt: at } },
  history: [
    { dest: 'DTW', date: '2026-11-06', dep: '20:12' },
    { dest: 'DTW', date: '2026-11-07', dep: '20:12' },
    { dest: 'MCO', date: '2026-11-08', dep: '16:40' },
  ],
};
const log = {
  recent: [
    { dest: 'DTW', kind: 'opened', state: 'sent', ack: 'shown', at: NOW - 20 * 60000 },
    { dest: 'DTW', kind: 'opened', state: 'sent', ack: 'shown', at: NOW - 80 * 60000 },
    { dest: 'MCO', kind: 'cheaper', state: 'pending', ack: null, at: NOW - 40 * 60000 },
  ],
  pending: 1,
  dead: 0,
  lastReason: 'push: HTTP 429',
};
const ROUTES = [{ dest: 'DTW' }, { dest: 'MCO' }, { dest: 'ATL' }];
const ctx = reelData({ view: buildBoard(state, NOW), state, now: NOW, log, routes: ROUTES });

// --- the registry -----------------------------------------------------------
eq(REEL.length, 11, 'eleven variants: six of theirs, five of ours');
eq(new Set(REEL.map((v) => v.id)).size, 11, 'every variant has its own id');
eq(new Set(REEL.map((v) => v.n)).size, 11, 'and its own number on the dock');
ok(REEL.slice(0, 6).every((v) => v.src === 'theirs'), 'the first six are their structures, labelled as theirs');
ok(REEL.slice(6).every((v) => v.src === 'ours'), 'the last five are ours');
ok(REEL.every((v) => v.why && v.why.length > 20), 'each variant states what it is for, in the switcher');
ok(reelVariant('3') === reelVariant('t3'), 'a typed number and an id resolve to the same page');
ok(reelVariant('nonsense') === null, 'an unknown id is null, not a silent fallback');

// --- the dataset ------------------------------------------------------------
eq(ctx.days.length, 7, 'the week is seven days');
eq(ctx.days[0].fares, 2, 'both of todays fares are seen');
ok(ctx.days[0].slotCount >= 1, 'and the weekday DTW has been observed on is known');
ok(ctx.days.every((d) => !d.isLive || d.rows.length === d.fares), 'a live day counts the rows it holds');
ok(ctx.days.slice(2).every((d) => d.fares === 0), 'no fare is ever drawn on a day the collector did not ask about');
eq(ctx.log.groups.length, 2, 'two identical alerts coalesce; a third, different one does not');
eq(ctx.log.groups.find((g) => g.dest === 'DTW').n, 2, 'the group carries how many times it fired');
ok(ctx.routes.some((r) => r.observations > 0), 'the ledger contributes route observations');
ok(ctx.cold === false, 'a state with history is not a cold start');

// --- every page -------------------------------------------------------------
const FARE = /^\$(15\.41|22\.10|25\.21)$/;
for (const v of REEL) {
  const html = v.render(ctx);
  ok(html.startsWith('<!doctype html>'), `${v.id} is a document`);
  ok(!/undefined/.test(html), `${v.id} never prints undefined`);
  ok(!/NaN/.test(html), `${v.id} never prints NaN`);
  ok(!/\[object Object\]/.test(html), `${v.id} never prints a whole object`);
  // Text, not CSS: `text-size-adjust:100%` is not a claim. A percentage in the copy
  // would be a share with a denominator nobody can see, which is what the drafts did.
  const visible = html.replace(/<style>[\s\S]*?<\/style>/g, '').replace(/<script>[\s\S]*?<\/script>/g, '');
  ok(!/%/.test(visible), `${v.id} claims no percentage: a share is not evidence`);
  for (const m of visible.match(/\$[0-9.]+/g) || []) ok(FARE.test(m), `${v.id} only prints fares the sweep saw (got ${m})`);
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  // Four structures are static on purpose (a ledger, a spine, two clocks). The seven
  // that depend on a tap must actually ship the tap, or they are pictures of an idea.
  if (['t1', 't2', 't4', 't6', 'm7', 'm8', 'm9'].includes(v.id)) {
    ok(scripts.length >= 1, `${v.id} emits the behaviour it depends on`);
  }
  for (const body of scripts) {
    try {
      new Function(body);
    } catch (err) {
      assert.fail(`${v.id} emits a script that does not parse: ${err.message}`);
    }
  }
  ok(/<meta name="viewport"/.test(html), `${v.id} is built for the phone`);
}

// Dashes are drawn, not omitted: the grid and ledger state what they do not know.
for (const id of ['t3', 'm9']) {
  const html = reelVariant(id).render(ctx);
  ok(/&#8212;|—/.test(html), `${id} draws a dash rather than an empty cell`);
}
// The timeline refuses to name a release hour on three sightings.
ok(/enough timed sightings|no route has enough/i.test(reelVariant('t5').render(ctx)), 't5 states its shortfall instead of guessing an hour');
// The deck keeps the coalesced log and the doors.
const deck = reelVariant('m7').render(ctx);
ok(/class="door/.test(deck), 'the deck still has its doors');
ok(/2×/.test(deck), 'and the log states a repeated alert as a count');

// --- the switcher -----------------------------------------------------------
const shell = reelShell(ctx);
ok(shell.split('"id":"').length - 1 === 11, 'the dock holds all eleven');
ok(shell.includes('BASE="/reel"'), 'the frame is rooted at the path it was served from');
ok((shell.match(/<option value=/g) || []).length === 11, 'the dropdown lists every UI');
ok(shell.split('<optgroup').length - 1 === 2, 'and separates their structures from ours');
ok(shell.includes("BASE+'/'+v.id"), 'the frame points at one variant at a time');
ok(/pick\.addEventListener\('change'/.test(shell), 'choosing from the dropdown navigates');
const inApp = reelShell(ctx, 'm9', '/s/abcdefgh/ui');
ok(inApp.includes('BASE="/s/abcdefgh/ui"'), 'the same shell lives inside the app\u2019s scope');
ok(!inApp.includes('BASE="/reel"'), 'and does not leak the public prefix into it');
ok(/localStorage/.test(shell), 'the switcher remembers where you were');
ok(/ArrowRight/.test(shell), 'and can be driven from a keyboard');
for (const body of [...shell.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])) {
  try {
    new Function(body);
  } catch (err) {
    assert.fail(`the shell script does not parse: ${err.message}`);
  }
}

// --- the way in -------------------------------------------------------------
// The reel is only reachable from the app if the board's own footer offers it, and
// only the routes that can serve it may print the link. A footer pointing at a path
// that 404s is worse than no link: it teaches the reader the feature is broken.
const boardUi = renderPage(buildBoard(state, NOW), state, [], NOW, { reelHref: '/s/abcdefgh/ui' });
ok(boardUi.includes('href="/s/abcdefgh/ui"'), 'the board links into the reel inside its own scope');
const boardPlain = renderPage(buildBoard(state, NOW), state, [], NOW, {});
ok(!/Eleven layouts/.test(boardPlain), 'a page with nowhere to link prints no link');

// --- cold start -------------------------------------------------------------
const cold = reelData({ view: buildBoard({ updatedAt: NOW, sweeps: [] }, NOW), state: {}, now: NOW, log: null, routes: ROUTES });
ok(cold.days.every((d) => d.band === 'none'), 'with no observations every day says so');
for (const v of REEL) {
  const html = v.render(cold);
  ok(!/undefined|NaN/.test(html), `${v.id} survives an empty history`);
}

console.log(`reel: ${REEL.length} variants rendered, all scripts parse`);
