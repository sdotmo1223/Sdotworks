// The reel's shared surface: the project's own ink, so eleven structures are judged
// on structure. Their palettes were all near-black with amber; keeping ours means a
// variant can only win or lose on the layout it chose.
export const esc = (s) =>
  String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const money = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return '';
  return `$${n.toFixed(2)}`;
};

export const hhmm = (ts) => {
  const n = Number(ts);
  if (!Number.isFinite(n) || n <= 0) return '';
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(n));
  } catch {
    return '';
  }
};

export const TOKENS = `
:root{
  --ink:#0a0a09; --ink2:#0e0e0c; --ink3:#141412;
  --fg:#f4f0e5; --mut:#9a9485; --dim:#6b6658; --faint:#4a4740;
  --acid:#d9f24d; --amber:#f0a72e; --red:#e5484d; --green:#7ddc8c;
  --rule:#26251f; --rule2:#33322a;
  --mono:ui-monospace,'SF Mono',SFMono-Regular,Menlo,Consolas,monospace;
  --sans:'Helvetica Neue',Arial,sans-serif;
}
*{box-sizing:border-box;margin:0;padding:0}
html,body{background:var(--ink);color:var(--fg);scrollbar-width:none}
/* Inside a 412 px frame a scrollbar is 8 px of a page's width spent on chrome the
   reader never uses: the frame scrolls, and the switcher is the only navigation. */
body::-webkit-scrollbar{width:0;height:0}
body{font:12px/1.45 var(--mono);-webkit-text-size-adjust:100%}
a{color:inherit}
.k{font-size:8px;letter-spacing:.16em;text-transform:uppercase;color:var(--dim)}
.hd{display:flex;align-items:baseline;justify-content:space-between;gap:8px;padding:12px 14px 9px;border-bottom:1px solid var(--rule)}
.hd h1{font:700 15px/1 var(--sans);letter-spacing:.12em;text-transform:uppercase}
.hd .sub{font-size:8px;letter-spacing:.14em;text-transform:uppercase;color:var(--dim)}
.foot{padding:10px 14px 16px;border-top:1px solid var(--rule);color:var(--dim);font-size:8.5px;line-height:1.6}
.pill{border:1px solid var(--rule2);padding:1px 4px;font-size:8px;letter-spacing:.06em;color:var(--dim)}
.pill.live{border-color:var(--acid);color:var(--acid)}
.pill.warn{border-color:var(--amber);color:var(--amber)}
.dash{color:var(--faint)}
`;

// Every variant document carries the same honesty footer, so a page that looks tidy
// cannot quietly omit what its numbers are.
export function doc({ title, body, css = '', js = '', data = null, foot = '' }) {
  const payload = data ? `<script>window.REEL=${JSON.stringify(data).replace(/</g, '\\u003c')}</script>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>${esc(title)}</title>
<style>${TOKENS}${css}</style></head>
<body>${body}${foot ? `<div class="foot">${foot}</div>` : ''}${payload}${js ? `<script>${js}</script>` : ''}</body></html>`;
}

export const LIVE_NOTE = 'Fares are the GoWild fare plus fees as Frontier returns it: an estimate, never a verified total.';

export const SCHEDULE_NOTE =
  'Times without a fare are departures this collector has already seen on that weekday. A count, not a prediction.';
