#!/usr/bin/env node
/**
 * ingest-response.mjs — the return channel.
 *
 * The reviewer works on a machine that cannot reach this repository. Their reply arrives as
 * pasted text. This tool turns that text into filed, indexed, committed records under inbox/,
 * so the reviewer's output survives the chat window closing and a later session can act on it.
 *
 * A reply carries one or more blocks shaped like:
 *
 *   === SDOTWORKS-RESPONSE v1 ===
 *   ### ID
 *   freshness-window-40min-gate
 *   ### KIND
 *   correction
 *   ### AREA
 *   collection
 *   ### CLAIM
 *   One sentence.
 *   ### EVIDENCE
 *   Why.
 *   ### CHANGE
 *   The smallest edit.
 *   ### BREAKS
 *   none
 *   ### UNKNOWNS
 *   What could not be verified.
 *   === END ===
 *
 * Usage
 *   node tools/ingest-response.mjs <file>        file every block found in <file>
 *   node tools/ingest-response.mjs -             read the paste from stdin (Ctrl-D to end)
 *   node tools/ingest-response.mjs --dry-run -   validate and report, write nothing
 *   node tools/ingest-response.mjs --list        list what is filed and what is still open
 *   node tools/ingest-response.mjs --reindex     rebuild inbox/INDEX.md from the filed files
 *
 * Validation is all-or-nothing: if any block in the input is invalid, nothing is written.
 * No dependencies, no network, no shell. It reads text and writes text.
 *
 * See inbox/README.md and docs/returning-corrections.md.
 */

import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from 'node:fs';
import { join, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const INBOX = join(ROOT, 'inbox');
const INDEX = join(INBOX, 'INDEX.md');
const RESERVED = new Set(['README.md', 'TEMPLATE.md', 'INDEX.md']);

const OPEN = /^=+\s*SDOTWORKS-RESPONSE\s*v1\s*=+$/i;
const CLOSE = /^=+\s*END\s*=+$/i;
const FIELD = /^#{1,4}\s+([A-Za-z][A-Za-z0-9 _-]{0,30}?)\s*$/;

const REQUIRED = ['ID', 'KIND', 'AREA', 'CLAIM', 'EVIDENCE', 'CHANGE', 'BREAKS', 'UNKNOWNS'];
const OPTIONAL = ['SEVERITY', 'CONFIDENCE', 'INVARIANTS', 'ASKS'];
const KNOWN = new Set([...REQUIRED, ...OPTIONAL]);

const KINDS = new Set(['correction', 'idea', 'answer', 'question', 'rejected']);
const AREAS = new Set([
  'architecture',
  'data',
  'interface',
  'collection',
  'design',
  'docs',
  'operations',
]);
const SEVERITIES = new Set(['blocking', 'important', 'nice-to-have', 'note']);
const CONFIDENCES = new Set(['high', 'medium', 'low']);

// Hard failures: these are strings no reviewer needs to quote to make a point.
const SECRET_ERRORS = [
  [/\beyJ[A-Za-z0-9_-]{10,}/g, 'a JWT'],
  [/\b(datadome|cf_clearance|__cf_bm|frntr_session)\s*=\s*\S/gi, 'a session cookie'],
  [
    /\b(FRONTIER_COOKIE|BOARD_TOKEN|BOARD_WRITE_TOKEN|CF_API_TOKEN|GH_TOKEN|OPENAI_API_KEY)\b\s*[:=]\s*[A-Za-z0-9._~+/=-]{16,}/g,
    'a secret name with a value after it',
  ],
  [/\bgh[pousr]_[A-Za-z0-9]{20,}\b/g, 'a GitHub token'],
  [/\b\d{6,}:[A-Za-z0-9_-]{30,}\b/g, 'a bot token'],
];

// Warnings only: plausible in honest evidence, worth a second look before committing.
const SECRET_WARN = [
  [/\b[A-Fa-f0-9]{32,}\b/g, 'a long hex string — make sure it is not a namespace id or key'],
  [/\brdu-gowild-board\.[A-Za-z0-9-]+\.workers\.dev\b/gi, 'a live deployment hostname'],
  [/Bearer\s+[A-Za-z0-9._-]{20,}/g, 'a bearer token'],
];

function usage() {
  return [
    'Usage',
    '  node tools/ingest-response.mjs <file>        file every block found in <file>',
    '  node tools/ingest-response.mjs -             read the paste from stdin',
    '  node tools/ingest-response.mjs --dry-run -   validate and report, write nothing',
    '  node tools/ingest-response.mjs --list        list filed and open items',
    '  node tools/ingest-response.mjs --reindex     rebuild inbox/INDEX.md',
    '',
    'Blocks are delimited by "=== SDOTWORKS-RESPONSE v1 ===" and "=== END ===".',
    'See inbox/TEMPLATE.md.',
  ].join('\n');
}

// ---------------------------------------------------------------- parsing

function parse(text) {
  const lines = text.split(/\r?\n/);
  const blocks = [];
  const errors = [];
  let cur = null;
  let current = null;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.trim();

    if (OPEN.test(line)) {
      if (cur) errors.push(`line ${cur.line}: this block was never closed with "=== END ==="`);
      cur = { line: i + 1, fields: {} };
      current = null;
      continue;
    }

    if (CLOSE.test(line)) {
      if (!cur) {
        errors.push(`line ${i + 1}: "=== END ===" with no open block above it`);
        continue;
      }
      blocks.push(cur);
      cur = null;
      current = null;
      continue;
    }

    if (!cur) continue;

    const m = FIELD.exec(line);
    if (m) {
      const key = m[1].trim().toUpperCase().replace(/\s+/g, '-');
      if (KNOWN.has(key)) {
        if (key in cur.fields) {
          errors.push(
            `line ${i + 1}: ${key} appears twice in the block opened at line ${cur.line} — ` +
              'use one field and a sub-heading inside it',
          );
        } else {
          cur.fields[key] = [];
        }
        current = key;
        continue;
      }
      // Not a field name: a sub-heading inside the current field. Keep the text.
    }

    if (current) cur.fields[current].push(raw);
  }

  if (cur) errors.push(`line ${cur.line}: block has no "=== END ===" marker`);
  if (!blocks.length && !errors.length) {
    errors.push('no "=== SDOTWORKS-RESPONSE v1 ===" block found in the pasted text');
  }

  return { blocks, errors };
}

function slug(value) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function oneLine(value, max) {
  const flat = String(value).replace(/\s+/g, ' ').trim();
  return (flat.length > max ? flat.slice(0, max - 1).trimEnd() + '…' : flat).replace(/"/g, "'");
}

function scan(key, value, allowSecrets) {
  const errors = [];
  const warnings = [];
  for (const [pattern, label] of SECRET_ERRORS) {
    for (const hit of value.matchAll(pattern)) {
      const message = `${key} looks like it contains ${label} ("${hit[0].slice(0, 12)}…")`;
      if (allowSecrets) warnings.push(`${message} — filed anyway (--force-secrets)`);
      else errors.push(`${message} — remove it; --force-secrets overrides only for a fake literal`);
    }
  }
  for (const [pattern, label] of SECRET_WARN) {
    for (const hit of value.matchAll(pattern)) {
      warnings.push(`${key} contains ${label} ("${hit[0].slice(0, 16)}…")`);
    }
  }
  return { errors, warnings };
}

// ------------------------------------------------------------ validation

function check(block, allowSecrets) {
  const errors = [];
  const warnings = [];
  const f = {};

  for (const key of KNOWN) {
    if (!(key in block.fields)) continue;
    f[key] = block.fields[key]
      .join('\n')
      .replace(/[ \t]+$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  for (const key of REQUIRED) {
    if (!f[key]) errors.push(`block at line ${block.line}: ${key} is missing or empty`);
  }
  if (errors.length) return { errors, warnings };

  const id = slug(f.ID);
  if (id.length < 4) {
    errors.push(`block at line ${block.line}: ID "${f.ID}" does not make a usable slug`);
  }

  const kind = f.KIND.trim().toLowerCase();
  if (!KINDS.has(kind)) {
    errors.push(
      `block at line ${block.line}: KIND must be one of ${[...KINDS].join(', ')} — got "${kind}"`,
    );
  }

  const area = f.AREA.trim().toLowerCase();
  if (!AREAS.has(area)) {
    errors.push(
      `block at line ${block.line}: AREA must be one of ${[...AREAS].join(', ')} — got "${area}"`,
    );
  }

  const severity = (f.SEVERITY || 'note').trim().toLowerCase().replace(/\s+/g, '-');
  if (!SEVERITIES.has(severity)) {
    errors.push(
      `block at line ${block.line}: SEVERITY must be one of ${[...SEVERITIES].join(', ')} — got "${severity}"`,
    );
  }

  const confidence = (f.CONFIDENCE || '').trim().toLowerCase();
  if (confidence && !CONFIDENCES.has(confidence)) {
    errors.push(
      `block at line ${block.line}: CONFIDENCE must be one of ${[...CONFIDENCES].join(', ')} — got "${confidence}"`,
    );
  }

  let invariants = 'unspecified';
  const rawInvariants = (f.INVARIANTS || '').trim();
  if (rawInvariants && rawInvariants.toLowerCase() !== 'none') {
    const named = rawInvariants
      .toUpperCase()
      .split(/[\s,]+/)
      .filter(Boolean);
    const bad = named.filter((name) => !/^I[1-9]$/.test(name));
    if (bad.length) {
      errors.push(
        `block at line ${block.line}: INVARIANTS must be "none" or a list like "I3, I7" — got "${rawInvariants}"`,
      );
    }
    invariants = named.join(', ');
  }

  for (const key of ['CLAIM', 'EVIDENCE', 'CHANGE', 'BREAKS', 'UNKNOWNS', 'ASKS']) {
    if (!f[key]) continue;
    const result = scan(key, f[key], allowSecrets);
    errors.push(...result.errors);
    warnings.push(...result.warnings);
  }

  if (errors.length) return { errors, warnings };

  return {
    errors,
    warnings,
    item: {
      id,
      kind,
      area,
      severity,
      confidence,
      invariants,
      claim: f.CLAIM,
      evidence: f.EVIDENCE,
      change: f.CHANGE,
      breaks: f.BREAKS,
      unknowns: f.UNKNOWNS,
      asks: f.ASKS || '',
      line: block.line,
    },
  };
}

// --------------------------------------------------------------- writing

function render(item, filed) {
  const front = [
    '---',
    `id: ${item.id}`,
    `filed: ${filed}`,
    `kind: ${item.kind}`,
    `area: ${item.area}`,
    `severity: ${item.severity}`,
  ];
  if (item.confidence) front.push(`confidence: ${item.confidence}`);
  front.push(`invariants: ${item.invariants}`);
  front.push('status: open');
  front.push(`claim: "${oneLine(item.claim, 140)}"`);
  front.push('source: pasted review response');
  front.push('---');

  const body = [
    '',
    `# ${oneLine(item.claim, 90)}`,
    '',
    '> Filed by `tools/ingest-response.mjs` from the reviewer\'s pasted reply.',
    '> `status` lives in the front matter: `open`, then `accepted` / `rejected` / `done`.',
    '> Record the outcome under `## Resolution`. Do not edit what the reviewer wrote.',
    '',
  ];

  const sections = [
    ['CLAIM', item.claim],
    ['EVIDENCE', item.evidence],
    ['CHANGE', item.change],
    ['BREAKS', item.breaks],
    ['UNKNOWNS', item.unknowns],
    ['ASKS', item.asks],
  ];
  for (const [key, value] of sections) {
    if (!value) continue;
    body.push(`## ${key}`, '', value, '');
  }

  body.push('## Resolution', '', '_Not resolved yet._', '');

  return front.join('\n') + '\n' + body.join('\n');
}

function readMeta(file) {
  const text = readFileSync(file, 'utf8');
  const meta = { file: basename(file) };
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m) return meta;
  for (const line of m[1].split(/\r?\n/)) {
    const mm = /^([A-Za-z_]+):\s*(.*)$/.exec(line);
    if (mm) meta[mm[1]] = mm[2].trim().replace(/^"(.*)"$/, '$1');
  }
  return meta;
}

function filedItems() {
  if (!existsSync(INBOX)) return [];
  return readdirSync(INBOX)
    .filter((name) => name.endsWith('.md') && !RESERVED.has(name))
    .map((name) => readMeta(join(INBOX, name)))
    .filter((meta) => meta.id)
    .sort((a, b) => `${a.filed} ${a.id}`.localeCompare(`${b.filed} ${b.id}`));
}

function cell(value) {
  return String(value || '').replace(/\|/g, '\\|');
}

function writeIndex() {
  const items = filedItems();
  const open = items.filter((item) => item.status === 'open').length;
  const lines = [
    '# Inbox index',
    '',
    'Filed responses from the reviewer. Maintained by `tools/ingest-response.mjs` — do not edit',
    'by hand; run `node tools/ingest-response.mjs --reindex` after resolving one.',
    '',
    `${items.length} filed, ${open} open.`,
    '',
    '| Filed | Id | Kind | Area | Severity | Status | Claim |',
    '|---|---|---|---|---|---|---|',
  ];
  for (const item of items) {
    lines.push(
      `| ${item.filed} | \`${item.id}\` | ${item.kind} | ${item.area} | ${item.severity} | ${item.status} | ${cell(item.claim)} |`,
    );
  }
  lines.push('');
  writeFileSync(INDEX, lines.join('\n'));
  return { total: items.length, open };
}

// ------------------------------------------------------------------ main

function main() {
  const argv = process.argv.slice(2);
  const flags = new Set(argv.filter((arg) => arg.startsWith('--')));
  const files = argv.filter((arg) => !arg.startsWith('--'));

  if (flags.has('--help') || flags.has('-h')) {
    console.log(usage());
    return 0;
  }

  if (flags.has('--list')) {
    const items = filedItems();
    if (!items.length) {
      console.log('inbox/ is empty — nothing filed yet.');
      return 0;
    }
    for (const item of items) {
      const mark = item.status === 'open' ? 'open    ' : `${item.status}`.padEnd(8);
      console.log(`${mark} ${item.filed}  ${item.id}  [${item.area}/${item.severity}]  ${item.claim || ''}`);
    }
    const open = items.filter((item) => item.status === 'open').length;
    console.log(`\n${items.length} filed, ${open} open.`);
    return 0;
  }

  if (flags.has('--reindex')) {
    const { total, open } = writeIndex();
    console.log(`inbox/INDEX.md rebuilt: ${total} filed, ${open} open.`);
    return 0;
  }

  const source = files[0];
  let text;
  if (!source || source === '-') {
    if (process.stdin.isTTY) {
      console.log(usage());
      return 0;
    }
    text = readFileSync(0, 'utf8');
  } else {
    if (!existsSync(source)) {
      console.error(`No such file: ${source}`);
      return 2;
    }
    text = readFileSync(source, 'utf8');
  }

  const { blocks, errors: parseErrors } = parse(text);
  const failures = [...parseErrors];
  const warnings = [];
  const items = [];

  for (const block of blocks) {
    const result = check(block, flags.has('--force-secrets'));
    failures.push(...result.errors.map((e) => (e.startsWith('block') ? e : `block at line ${block.line}: ${e}`)));
    warnings.push(...result.warnings.map((w) => `line ${block.line}: ${w}`));
    if (result.item) items.push(result.item);
  }

  const onDisk = new Map(filedItems().map((item) => [item.id, item.file]));
  const seen = new Set();
  for (const item of items) {
    if (onDisk.has(item.id)) {
      failures.push(
        `block at line ${item.line}: id "${item.id}" is already filed as inbox/${onDisk.get(item.id)} — ` +
          'use a new id, or edit that file if you are correcting it',
      );
    }
    if (seen.has(item.id)) failures.push(`block at line ${item.line}: id "${item.id}" appears twice in this paste`);
    seen.add(item.id);
  }

  for (const warning of warnings) console.log(`  warning: ${warning}`);

  if (failures.length) {
    console.error('\nNothing was written. Fix these and run again:\n');
    for (const failure of failures) console.error(`  ! ${failure}`);
    console.error('');
    return 1;
  }

  const filed = new Date().toISOString().slice(0, 10);

  if (flags.has('--dry-run')) {
    console.log(`\n${items.length} block(s) valid — nothing written (--dry-run).`);
    for (const item of items) console.log(`  inbox/${filed}-${item.id}.md  [${item.kind}/${item.area}]`);
    return 0;
  }

  mkdirSync(INBOX, { recursive: true });
  for (const item of items) {
    const path = join(INBOX, `${filed}-${item.id}.md`);
    writeFileSync(path, render(item, filed));
    console.log(`filed  inbox/${filed}-${item.id}.md  [${item.kind}/${item.area}/${item.severity}]`);
  }

  const { total, open } = writeIndex();
  console.log(`\ninbox/INDEX.md: ${total} filed, ${open} open.`);
  console.log('Resolve by editing status in the front matter, then run --reindex.');
  return 0;
}

process.exitCode = main();
