import os, io

root = 'project'
rows = []
TEXT = ('.md', '.js', '.mjs', '.json', '.yml', '.toml', '.sh', '.java', '.xml',
        '.txt', '.ps1', '.html', '.css', '.gradle', '.properties')

# Ignored build/output directories are not project files: `npm run dry` leaves
# `.dry/` snapshots behind, and indexing them made the inventory grow on its own.
SKIP_DIRS = ('node_modules', '.git', '.dry', '.wrangler', 'dist', 'coverage')

for dp, dn, fn in os.walk(root):
    dn[:] = [d for d in dn if d not in SKIP_DIRS]
    for f in sorted(fn):
        p = os.path.join(dp, f)
        p = p.replace(chr(92), '/')
        ext = os.path.splitext(f)[1].lower()
        size = os.path.getsize(os.path.join(root, p.split('/', 1)[1]))
        lines = ''
        if ext in TEXT:
            try:
                with io.open(p, 'r', encoding='utf-8', errors='replace') as fh:
                    lines = str(sum(1 for _ in fh))
            except Exception:
                lines = ''
        rows.append((p, lines, size))

groups = {}
for p, l, s in rows:
    parts = p.split('/')
    if len(parts) > 2:
        top = parts[0] + '/' + parts[1]
    else:
        top = parts[0] + '/ (top level)'
    groups.setdefault(top, []).append((p, l, s))

tier = {
    'project/AGENTS.md': 'T0', 'project/README.md': 'T1', 'project/BRIEF.md': 'T1',
    'project/HANDOFF.md': 'T1', 'project/FAILURES.md': 'T1', 'project/REVIEW.md': 'T2',
    'project/REPORT.md': 'T2', 'project/MONITOR.md': 'T2', 'project/TASKS.md': 'T3',
    'project/PLAN.md': 'T3', 'project/PLAN-WEEK.md': 'T3', 'project/COLLECTION.md': 'T2',
    'project/src/index.js': 'T2', 'project/src/board.js': 'T2', 'project/src/outbox.mjs': 'T2',
    'project/collector/parse.mjs': 'T2', 'project/src/render.js': 'T3',
    'project/src/watch.mjs': 'T3', 'project/src/push.mjs': 'T3',
    'project/collector/collect.mjs': 'T3', 'project/src/routes.js': 'T2',
}

out = []
out.append('# File index\n')
out.append('Every file in `project/`, so a file can be requested or sliced without opening the')
out.append('repository. Line counts are exact at the time of packaging. Regenerate with')
out.append('`python tools/build-file-index.py` after adding files.\n')
out.append('Tiers come from `how-to-send-this-to-an-agent.md`: **T0** paste first, **T1** paste when')
out.append('the conversation narrows to that area, **T2** paste source deliberately, **T3** reference')
out.append('only — read it if the question is specifically about it.\n')

for top in sorted(groups):
    out.append('\n## `%s/`\n' % top)
    out.append('| File | Lines | KB | Tier |')
    out.append('|---|---:|---:|:--:|')
    for p, l, s in sorted(groups[top]):
        t = tier.get(p, 'T3')
        rel = p.split('/', 1)[1]
        out.append('| `%s` | %s | %.0f | %s |' % (rel, l or '-', s / 1024.0, t))

with io.open('docs/file-index.md', 'w', encoding='utf-8', newline='\n') as fh:
    fh.write('\n'.join(out) + '\n')

print('written', len(rows), 'files')
