#!/usr/bin/env node
/**
 * review-digest.mjs — the round summary, derived instead of remembered.
 *
 * `inbox/` is the record: one file per filed block, with `status` in the front matter and
 * the owner's outcome under `## Resolution`. The round summaries in `docs/` were written by
 * hand, which is how one of them came to say "10 done, 7 accepted" while the files said
 * 6 and 11. This tool reads the files and prints the inventory: counts, decisions, the
 * work that was accepted, what is still open, and the asks nobody has answered.
 *
 * Usage
 *   node tools/review-digest.mjs                    print the digest to stdout
 *   node tools/review-digest.mjs --out docs/round-5.md
 *   node tools/review-digest.mjs --status open      only one status
 *   node tools/review-digest.mjs --quiet            counts only
 *
 * Rules it follows, so the output cannot overstate:
 *   - it never infers a decision: `done`/`rejected` come from the file's `status`;
 *   - an item whose resolution is still `_Not resolved yet._` is reported as open, even if
 *     its status says otherwise (the two disagreeing is a bug worth seeing);
 *   - `ASKS` is only "unanswered" on an item with no decision recorded. An accepted item's
 *     asks are the owner's, not the reviewer's, and the resolution is where they live.
 *
 * No dependencies, no network, read-only.
 */
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INBOX = join(ROOT, 'inbox');
const RESERVED = new Set(['README.md', 'TEMPLATE.md', 'INDEX.md']);
const ORDER = ['done', 'accepted', 'rejected', 'open'];

function usage() {
  return [
    'Usage',
    '  node tools/review-digest.mjs                      print to stdout',
    '  node tools/review-digest.mjs --out <path>         write the digest',
    '  node tools/review-digest.mjs --status <status>    filter one status',
    '  node tools/review-digest.mjs --quiet              counts only',
    '',
    'Reads inbox/*.md; never writes to it.',
  ].join('\n');
}

function frontMatter(text) {
  const m = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m) return null;
  const meta = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    meta[kv[1]] = kv[2].trim().replace(/^"(.*)"$/, '$1');
  }
  return meta;
}

function section(text, name) {
  const re = new RegExp(`^## ${name}\\s*$`, 'm');
  const m = re.exec(text);
  if (!m) return '';
  const rest = text.slice(m.index + m[0].length);
  const next = /^## /m.exec(rest);
  return (next ? rest.slice(0, next.index) : rest).trim();
}

function flat(value, max) {
  const s = String(value || '')
    .replace(/\s+/g, ' ')
    .replace(/^_+|_+$/g, '')
    .trim();
  if (s.length <= max) return s;
  return `${s.slice(0, max - 1).trimEnd()}…`;
}

function outcome(body) {
  const s = flat(body, 400);
  if (!s || /^Not resolved yet\.?$/i.test(s)) return '';
  // First sentence, so a three-paragraph resolution stays one line in the inventory.
  const cut = /^(.{20,}?[.!?])\s/.exec(s);
  return cut ? cut[1] : s;
}

function load() {
  if (!existsSync(INBOX)) return [];
  const items = [];
  const problems = [];
  for (const name of readdirSync(INBOX)) {
    if (!name.endsWith('.md') || RESERVED.has(name)) continue;
    const text = readFileSync(join(INBOX, name), 'utf8');
    const meta = frontMatter(text);
    if (!meta || !meta.id) {
      problems.push(`${name}: no front matter with an id — skipped`);
      continue;
    }
    const resolution = section(text, 'Resolution');
    const resolved = Boolean(resolution) && !/^_?Not resolved yet\.?_?$/i.test(resolution.trim());
    const status = String(meta.status || 'open').toLowerCase();
    items.push({
      file: name,
      id: meta.id,
      filed: meta.filed || '',
      kind: meta.kind || '',
      area: meta.area || '',
      severity: meta.severity || '',
      invariants: meta.invariants || '',
      status,
      resolved,
      claim: section(text, 'CLAIM') || meta.claim || '',
      asks: section(text, 'ASKS'),
      outcome: outcome(resolution),
    });
  }
  items.sort((a, b) => `${a.status} ${a.id}`.localeCompare(`${b.status} ${b.id}`));
  return { items, problems };
}

function counts(items) {
  const out = {};
  for (const item of items) out[item.status] = (out[item.status] || 0) + 1;
  return out;
}

function digest(items, problems, today) {
  const c = counts(items);
  const total = items.length;
  const order = [...ORDER.filter((s) => c[s]), ...Object.keys(c).filter((s) => !ORDER.includes(s))];
  const lines = [
    `Review digest — ${today}`,
    '',
    `${total} filed · ${order.map((s) => `${c[s]} ${s}`).join(' · ')}`,
    '',
    'Generated from `inbox/` by `tools/review-digest.mjs`. Counts are derived; edit the inbox,',
    'not this file. A decision is a `status` of `done` or `rejected` with a resolution.',
  ];

  const label = { done: 'Decided', accepted: 'Accepted', rejected: 'Ruled out', open: 'Open' };

  for (const status of order) {
    const group = items.filter((i) => i.status === status);
    if (!group.length) continue;
    lines.push('', `## ${label[status] || status} (${group.length})${status === 'accepted' ? ' — work to do' : ''}`);
    for (const item of group) {
      lines.push('', `- \`${item.id}\` — ${flat(item.claim, 160)}`);
      const bits = [item.kind, item.area, item.severity].filter(Boolean).join('/');
      const extra = [bits, item.invariants && item.invariants !== 'unspecified' ? item.invariants : '']
        .filter(Boolean)
        .join(' · ');
      if (extra) lines.push(`  ${extra}`);
      if (item.outcome) lines.push(`  outcome: ${flat(item.outcome, 220)}`);
      else if (item.resolved === false) lines.push('  outcome: none recorded');
      if (status === 'open' && item.asks && item.asks.toLowerCase() !== 'none') {
        lines.push(`  asks: ${flat(item.asks, 200)}`);
      }
    }
  }

  const unanswered = items.filter(
    (i) => i.asks && i.asks.toLowerCase() !== 'none' && !i.resolved && i.status !== 'done' && i.status !== 'rejected',
  );
  lines.push('', `## Asks with no resolution recorded (${unanswered.length})`);
  if (!unanswered.length) lines.push('', '- none');
  for (const item of unanswered) lines.push(`- \`${item.id}\`: ${flat(item.asks, 200)}`);

  const inconsistent = items.filter((i) => (i.status === 'done' || i.status === 'rejected') && !i.resolved);
  if (inconsistent.length) {
    lines.push('', '## Status without a resolution (fix the file)', '');
    for (const item of inconsistent) lines.push(`- \`${item.id}\` is ${item.status} but says nothing under Resolution`);
  }

  if (problems.length) {
    lines.push('', '## Skipped files', '');
    for (const problem of problems) lines.push(`- ${problem}`);
  }

  return `${lines.join('\n')}\n`;
}

function main() {
  const argv = process.argv.slice(2);
  if (argv.includes('--help') || argv.includes('-h')) {
    console.log(usage());
    return 0;
  }
  const flag = (name) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : null;
  };
  const { items, problems } = load();
  const filtered = flag('--status');
  const list = filtered ? items.filter((i) => i.status === filtered) : items;
  if (filtered && !list.length) {
    console.error(`No items with status "${filtered}".`);
    return 2;
  }

  const today = new Date().toISOString().slice(0, 10);
  const body = digest(list, problems, today);

  if (argv.includes('--quiet')) {
    const c = counts(list);
    console.log(`${list.length} filed · ${Object.entries(c).map(([k, v]) => `${v} ${k}`).join(' · ')}`);
    return 0;
  }

  const out = flag('--out');
  if (out) {
    writeFileSync(out, body);
    console.log(`wrote ${out} (${list.length} items)`);
    return 0;
  }

  process.stdout.write(body);
  return 0;
}

process.exitCode = main();
