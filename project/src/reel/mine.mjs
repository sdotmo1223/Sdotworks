// Five structures of ours, each taking a different thing from the review: the deck
// from Draft A, the shelf their pair builder implied, the grid with its receipts
// attached, one chronological spine, and a week rail set against the log.
//
// All five keep the invariants the drafts broke: a fare only where the sweep saw one,
// a count wherever a score was asked for, and a dash drawn rather than omitted.
import { doc, esc, money, hhmm as hhmmOf, LIVE_NOTE, SCHEDULE_NOTE } from './tokens.mjs';
import { slotPhrase } from './data.mjs';

const KIND = { opened: 'opened', soldout: 'sold out', cheaper: 'cheaper', departing: 'departing', briefing: 'briefing', zero: 'zero seats' };
const STATE = { sent: 'delivered', pending: 'retrying', dead: 'dead', expired: 'expired' };

const dayValue = (d) =>
  d.fares ? money(Math.min(...d.rows.map((r) => Number(r.allin)).filter(Number.isFinite))) : d.slotCount ? `${d.slotCount}` : '—';

// ---- 7. Deck, extended -----------------------------------------------------
export function deckWeek(ctx) {
  const rows = ctx.dates.flatMap((d) => d.rows || []);
  const groups = ctx.log.groups.slice(0, 5);
  const rail = ctx.days
    .map(
      (d, i) =>
        `<div class="dc${d.isLive ? ' live' : ''}"><span class="dw">${d.dow3}</span><b>${d.day}</b><span class="v">${dayValue(d)}</span></div>`,
    )
    .join('');
  const body = `
<div class="hd"><h1>RDU · GOWILD</h1><div class="sub">${ctx.ageMin == null ? 'no snapshot' : `updated ${ctx.ageMin} min ago`}</div></div>
<div class="doors"><a class="door on" href="#rows"><b>Board</b><span>${rows.length}</span></a><a class="door" href="#week"><b>Week</b><span>${ctx.weekSlots}</span></a><a class="door" href="#log"><b>Log</b><span>${ctx.log.recent.length || 'none'}</span></a></div>
<div class="week" id="week">${rail}</div>
<div class="band"><span>${ctx.days[0].dow3} ${ctx.days[0].day}</span><span>${ctx.weekFares} live fares · ${ctx.weekSlots} observed slots</span></div>
<div class="chips" id="chips"><button class="ch on" data-d="">All</button>${ctx.dates.map((d) => `<button class="ch" data-d="${esc(d.date)}">${esc((d.date || '').slice(8, 10))}</button>`).join('')}</div>
<div id="rows">${ctx.dates
    .map(
      (d) =>
        `<section class="dsec" data-date="${esc(d.date)}"><div class="dhd">${esc(d.date)}</div>${(d.rows || [])
          .map(
            (r) =>
              `<div class="row"><span class="t">${esc((r.dep || '').slice(11, 16))}</span><span class="dd">${esc(r.dest)}<i>${esc(r.city || '')}</i></span><span class="p">${esc(money(r.allin))}</span></div>`,
          )
          .join('')}${(d.rows || []).length ? '' : `<div class="empty">No bookable departure on this date. ${esc(d.status || '')}</div>`}</section>`,
    )
    .join('')}</div>
<div class="log" id="log"><div class="k">log · ${ctx.log.recent.length} in 24 h${ctx.log.dead ? ` · ${ctx.log.dead} never arrived` : ''}</div>${groups
    .map(
      (g) =>
        `<div class="ev ${esc(g.state)}"><b>${esc(g.dest)}</b><span>${esc(KIND[g.kind] || g.kind)}</span>${g.n > 1 ? `<em>${g.n}×</em>` : ''}<time>${esc(hhmmOf(g.at))}</time><span class="es">${esc(STATE[g.state] || g.state)}${g.state === 'sent' && !g.acked ? ' · unconfirmed' : ''}</span></div>`,
    )
    .join('') || '<div class="empty">Nothing has fired in the last 24 hours.</div>'}</div>`;
  const js = `var btns=document.querySelectorAll('.ch'),secs=document.querySelectorAll('.dsec');
for(var i=0;i<btns.length;i++)btns[i].addEventListener('click',function(){var d=this.getAttribute('data-d');
for(var j=0;j<btns.length;j++)btns[j].className='ch'+(btns[j]===this?' on':'');
for(var k=0;k<secs.length;k++)secs[k].style.display=(!d||secs[k].getAttribute('data-date')===d)?'':'none';});`;
  return doc({
    title: '7 · Deck, extended',
    body,
    js,
    css: `
.doors{display:grid;grid-template-columns:repeat(3,1fr);border-bottom:1px solid var(--rule)}
.door{display:flex;align-items:baseline;justify-content:center;gap:5px;padding:10px 2px;text-decoration:none;border-right:1px solid var(--rule);font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:var(--mut)}
.door:last-child{border-right:0}
.door b{font-weight:500;color:var(--fg)}
.door span{font-size:8px;color:var(--dim)}
.door.on{color:var(--acid);box-shadow:inset 0 -2px 0 var(--acid)}
.door.on b{color:var(--acid)}
.week{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));border-bottom:1px solid var(--rule);background:var(--ink2)}
.dc{display:flex;flex-direction:column;align-items:center;gap:2px;padding:7px 0;border-right:1px solid var(--rule)}
.dc:last-child{border-right:0}
.dc .dw{font-size:7.5px;color:var(--dim);letter-spacing:.08em}
.dc b{font-size:12px;font-weight:400;color:var(--mut)}
.dc .v{font-size:8.5px;color:var(--faint)}
.dc.live .v{color:var(--acid)}
.dc.live b{color:var(--fg)}
.band{display:flex;justify-content:space-between;padding:5px 14px;font-size:8px;letter-spacing:.08em;text-transform:uppercase;color:var(--dim);border-bottom:1px solid var(--rule)}
.chips{display:flex;gap:5px;padding:8px 14px;border-bottom:1px solid var(--rule)}
.ch{background:none;border:1px solid var(--rule2);color:var(--mut);font:inherit;font-size:8.5px;padding:3px 7px;letter-spacing:.06em}
.ch.on{border-color:var(--acid);color:var(--acid)}
.dsec{display:none}
.dhd{display:none}
.dsec:first-child{display:block}
.row{display:grid;grid-template-columns:44px 1fr auto;gap:8px;padding:8px 14px;border-bottom:1px solid var(--rule);align-items:center}
.row .t{font-size:10.5px;color:var(--mut)}
.row .dd{font-size:12px;letter-spacing:.05em}
.row .dd i{display:block;font-style:normal;font-size:7.5px;color:var(--faint);margin-top:2px}
.row .p{font-size:12px;color:var(--acid)}
.empty{padding:12px 14px;font-size:9.5px;color:var(--dim);line-height:1.6}
.log{border-top:1px solid var(--rule)}
.log .k{padding:8px 14px 4px;display:block}
.ev{display:flex;flex-wrap:wrap;gap:0 7px;align-items:baseline;padding:7px 14px;border-bottom:1px solid var(--rule);font-size:10px}
.ev b{font-weight:500;letter-spacing:.05em}
.ev span{color:var(--mut);font-size:9px}
.ev em{font-style:normal;color:var(--acid);font-size:9px}
.ev time{color:var(--faint);font-size:9px;margin-left:auto}
.ev .es{font-size:8px;text-transform:uppercase;letter-spacing:.06em;color:var(--dim)}
.ev.dead .es,.ev.expired .es{color:var(--red)}
.ev.pending .es{color:var(--amber)}`,
    foot: `${SCHEDULE_NOTE} ${LIVE_NOTE}`,
  });
}

// ---- 8. Shelf --------------------------------------------------------------
export function shelf(ctx) {
  const rows = ctx.dates.flatMap((d) => d.rows || []);
  const groups = ctx.log.groups.slice(0, 6);
  const body = `
<div class="hd"><h1>RDU · GOWILD</h1><div class="sub">${rows.length} bookable</div></div>
<div class="list">${ctx.dates
    .map(
      (d) =>
        `<div class="dh">${esc(d.date)}<span>${(d.rows || []).length ? `${d.rows.length} options` : esc(d.status || 'nothing')}</span></div>${(d.rows || [])
          .map(
            (r) =>
              `<div class="row"><span class="t">${esc((r.dep || '').slice(11, 16))}</span><span class="dd">${esc(r.dest)}<i>${esc(r.city || '')}</i></span><span class="p">${esc(money(r.allin))}</span></div>`,
          )
          .join('')}`,
    )
    .join('')}</div>
<div class="shelf">
  <div class="tabs"><button class="tb on" data-p="week">Week</button><button class="tb" data-p="pair">Pair</button><button class="tb" data-p="log">Log ${ctx.log.recent.length ? `· ${ctx.log.recent.length}` : ''}</button></div>
  <div class="pane on" id="p-week"><div class="wk">${ctx.days
    .map((d) => `<div class="wc"><span>${d.dow3}</span><b>${d.day}</b><i>${dayValue(d)}</i></div>`)
    .join('')}</div><div class="pn">${ctx.days[0].dow3} is live; the other five days carry departure times already observed, never a fare.</div></div>
  <div class="pane" id="p-pair">${(() => {
    const out = rows[0];
    const back = ctx.days[1];
    const leg = out ? (ctx.days[1].slots.find((s) => s.dest === out.dest) || null) : null;
    return out
      ? `<div class="pr"><span class="k">out</span><b>${esc((out.dep || '').slice(11, 16))} ${esc(out.dest)} ${esc(money(out.allin))}</b></div><div class="pr"><span class="k">back</span><b>${leg ? `${esc(leg.dep)} ${esc(out.dest)} · ${esc(slotPhrase(leg))}` : `no ${esc(out.dest)} departure observed on ${esc(back.dow3)}`}</b></div><div class="pn">A pair is the weaker leg: a live fare out and an observed schedule back is a real answer, not a round trip you can book.</div>`
      : '<div class="pn">No bookable departure on the board, so there is no pair to build.</div>';
  })()}</div>
  <div class="pane" id="p-log">${groups
    .map(
      (g) =>
        `<div class="ev"><b>${esc(g.dest)}</b><span>${esc(KIND[g.kind] || g.kind)}</span>${g.n > 1 ? `<em>${g.n}×</em>` : ''}<time>${esc(hhmmOf(g.at))}</time><span class="es">${esc(STATE[g.state] || g.state)}</span></div>`,
    )
    .join('') || '<div class="pn">Nothing has fired in the last 24 hours.</div>'}</div>
</div>`;
  const js = `var tb=document.querySelectorAll('.tb'),pn=document.querySelectorAll('.pane');
for(var i=0;i<tb.length;i++)tb[i].addEventListener('click',function(){var p=this.getAttribute('data-p');
for(var j=0;j<tb.length;j++)tb[j].className='tb'+(tb[j]===this?' on':'');
for(var k=0;k<pn.length;k++)pn[k].className='pane'+(pn[k].id==='p-'+p?' on':'');});`;
  return doc({
    title: '8 · Shelf',
    body,
    js,
    css: `
.list{padding-bottom:6px}
.dh{display:flex;justify-content:space-between;padding:7px 14px;background:var(--ink2);border-bottom:1px solid var(--rule);font-size:8px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
.row{display:grid;grid-template-columns:44px 1fr auto;gap:8px;padding:8px 14px;border-bottom:1px solid var(--rule);align-items:center}
.row .t{font-size:10.5px;color:var(--mut)}
.row .dd{font-size:12px;letter-spacing:.05em}
.row .dd i{display:block;font-style:normal;font-size:7.5px;color:var(--faint);margin-top:2px}
.row .p{font-size:12px;color:var(--acid)}
.shelf{border-top:1px solid var(--rule2);background:var(--ink2);position:sticky;bottom:0}
.tabs{display:grid;grid-template-columns:repeat(3,1fr);border-bottom:1px solid var(--rule)}
.tb{background:none;border:0;color:var(--mut);font:inherit;font-size:8.5px;letter-spacing:.12em;text-transform:uppercase;padding:9px 2px}
.tb.on{color:var(--acid);box-shadow:inset 0 -2px 0 var(--acid)}
.pane{display:none;padding:10px 14px 12px}
.pane.on{display:block}
.wk{display:grid;grid-template-columns:repeat(7,1fr);gap:1px}
.wc{display:flex;flex-direction:column;align-items:center;gap:1px;padding:3px 0;border-right:1px solid var(--rule)}
.wc:last-child{border-right:0}
.wc span{font-size:7px;color:var(--dim)}
.wc b{font-size:11px;font-weight:400}
.wc i{font-style:normal;font-size:8px;color:var(--mut)}
.pn{padding-top:8px;font-size:8.5px;color:var(--dim);line-height:1.6}
.pr{display:flex;gap:8px;padding:4px 0;font-size:10px;align-items:baseline}
.pr b{font-weight:400}
.ev{display:flex;gap:7px;align-items:baseline;padding:5px 0;font-size:9.5px;border-bottom:1px solid var(--rule)}
.ev b{font-weight:500}
.ev span{color:var(--mut);font-size:8.5px}
.ev em{font-style:normal;color:var(--acid);font-size:8.5px}
.ev time{margin-left:auto;color:var(--faint);font-size:8.5px}`,
    foot: `${SCHEDULE_NOTE}`,
  });
}

// ---- 9. Grid with receipts -------------------------------------------------
export function gridEvidence(ctx) {
  const cells = (r) =>
    ctx.days
      .map((d) => {
        const live = d.rows.find((x) => String(x.dest).toUpperCase() === r.dest);
        if (live)
          return `<button class="cl live" data-e="${esc(`${r.dest} ${d.dow3} ${d.day}: live fare ${money(live.allin)}, ${live.seats == null ? 'seats n/a' : `${live.seats} seats`}. Estimated all-in.`)}">${money(live.allin)}</button>`;
        const slot = (r.byDow[String(d.dow)] || [])[0];
        if (slot)
          return `<button class="cl obs ${esc(slot.confidence)}" data-e="${esc(`${r.dest} ${d.dow3} ${d.day}: ${slotPhrase(slot)}. Departure time only, no fare.`)}">${slot.n}</button>`;
        return `<button class="cl none" data-e="${esc(`${r.dest} ${d.dow3} ${d.day}: no observation yet. Nothing is known about this combination.`)}">—</button>`;
      })
      .join('');
  const body = `
<div class="hd"><h1>RDU · Grid</h1><div class="sub">tap any cell for its receipt</div></div>
<div class="gh"><span>route</span>${ctx.days.map((d) => `<span class="${d.isLive ? 'lv' : ''}">${d.day}</span>`).join('')}</div>
<div id="g">${ctx.routes.map((r) => `<div class="gr"><span class="rt">${r.dest}<i>${r.observations}</i></span>${cells(r)}</div>`).join('')}</div>
<div class="ev" id="ev"><span class="k">receipt</span><b>Tap a cell.</b> Every number here is a count or a fare, and each one can be opened to see which.</div>`;
  const js = `var g=document.getElementById('g'),ev=document.getElementById('ev');
g.addEventListener('click',function(e){var b=e.target.closest('button');if(!b)return;
var all=g.querySelectorAll('button');for(var i=0;i<all.length;i++)all[i].classList.remove('sel');
b.classList.add('sel');
ev.innerHTML='<span class="k">receipt</span><b>'+b.getAttribute('data-e')+'</b>';});`;
  return doc({
    title: '9 · Grid with receipts',
    body,
    js,
    css: `
/* minmax(0,1fr), not 1fr: a grid track will not shrink below its content's min-content
   width, and seven of them plus the label pushed the last column under the phone's edge.
   Measured on the S23 in-app at 411 CSS px. */
.gh,.gr{display:grid;grid-template-columns:54px repeat(7,minmax(0,1fr));border-bottom:1px solid var(--rule)}
.gh{background:var(--ink2)}
.gh span{padding:6px 0;text-align:center;font-size:8px;color:var(--dim);letter-spacing:.08em}
.gh span:first-child{text-align:left;padding-left:9px;font-size:7px}
.gh .lv{color:var(--fg)}
.gr .rt{display:flex;flex-direction:column;padding:8px 0 8px 9px;font-size:10.5px;letter-spacing:.05em;border-right:1px solid var(--rule)}
.gr .rt i{font-style:normal;font-size:7px;color:var(--faint)}
.cl{background:none;border:0;border-right:1px solid var(--rule);border-bottom:1px solid var(--rule);height:30px;font:inherit;font-size:9px;color:var(--faint);display:flex;align-items:center;justify-content:center;position:relative}
.cl.live{color:var(--acid);font-size:8.5px}
.cl.obs{color:var(--mut)}
.cl.obs.established{color:var(--fg)}
.cl.sel{background:#1b1a10;box-shadow:inset 0 0 0 1px var(--acid)}
.ev{display:block;padding:11px 14px;border-top:1px solid var(--rule2);font-size:9.5px;line-height:1.6;color:var(--mut);min-height:64px}
.ev .k{display:block;margin-bottom:4px}
.ev b{font-weight:400;color:var(--fg)}`,
    foot: `${SCHEDULE_NOTE} ${LIVE_NOTE}`,
  });
}

// ---- 10. Spine -------------------------------------------------------------
export function spine(ctx) {
  const items = [];
  for (const d of ctx.dates) {
    for (const r of d.rows || []) {
      items.push({ kind: 'dep', at: String((r.dep || '').slice(11, 16)), date: d.date, dest: r.dest, fare: money(r.allin), seats: r.seats, ts: Date.parse(r.dep) || 0 });
    }
  }
  for (const e of ctx.log.recent) {
    items.push({ kind: 'ev', at: hhmmOf(e.at), ts: Number(e.at) || 0, dest: e.dest, label: KIND[e.kind] || e.kind, state: e.state, acked: e.ack === 'shown' });
  }
  items.sort((a, b) => a.ts - b.ts);
  const dayOf = (ts) => new Date(ts).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'America/New_York' });
  let last = '';
  const rows = items
    .map((i) => {
      const d = dayOf(i.ts || Date.now());
      const head = d !== last ? `<div class="dayh">${esc(d)}</div>` : '';
      last = d;
      if (i.kind === 'dep')
        return `${head}<div class="it"><span class="t">${esc(i.at)}</span><span class="what">${esc(i.dest)}<i>estimated all-in${i.seats === 0 ? ' · sold out' : ''}</i></span><span class="p">${esc(i.fare)}</span></div>`;
      return `${head}<div class="it ev ${esc(i.state)}"><span class="t">${esc(i.at)}</span><span class="what">${esc(i.dest)}<i>${esc(i.label)} · ${esc(STATE[i.state] || i.state)}${i.state === 'sent' && !i.acked ? ' · unconfirmed' : ''}</i></span><span class="p dot"></span></div>`;
    })
    .join('');
  const body = `
<div class="hd"><h1>RDU · One clock</h1><div class="sub">departures and alerts, in time</div></div>
<div class="legend"><span><i class="dl"></i>live departure</span><span><i class="de"></i>alert</span></div>
<div class="spine">${rows || '<div class="empty">Nothing to place on the clock yet.</div>'}</div>`;
  return doc({
    title: '10 · One clock',
    body,
    css: `
.legend{display:flex;gap:14px;padding:7px 14px;border-bottom:1px solid var(--rule);font-size:8px;color:var(--dim)}
.legend i{width:6px;height:6px;display:inline-block;margin-right:4px;border-radius:50%}
.dl{background:var(--acid)}
.de{background:var(--amber)}
.dayh{padding:7px 14px;background:var(--ink2);border-bottom:1px solid var(--rule);font-size:8px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim);position:sticky;top:0}
.it{display:grid;grid-template-columns:44px 1fr auto;gap:8px;padding:8px 14px;border-bottom:1px solid var(--rule);align-items:center}
.it .t{font-size:10.5px;color:var(--mut)}
.it .what{font-size:11.5px;letter-spacing:.04em}
.it .what i{display:block;font-style:normal;font-size:8px;color:var(--faint);margin-top:2px}
.it .p{font-size:12px;color:var(--acid)}
.it .p.dot{width:7px;height:7px;border-radius:50%;background:var(--amber)}
.it.ev.dead .p.dot,.it.ev.expired .p.dot{background:var(--red)}
.it.ev.pending .p.dot{background:var(--amber)}
.empty{padding:16px 14px;font-size:9.5px;color:var(--dim)}`,
    foot: `Alerts keep their real receipt state (delivered, retrying, dead). A departure is a live fare, never a scheduled time dressed as one. ${LIVE_NOTE}`,
  });
}

// ---- 11. Two clocks --------------------------------------------------------
export function twoClocks(ctx) {
  const groups = ctx.log.groups.slice(0, 8);
  const body = `
<div class="hd"><h1>RDU · Two clocks</h1><div class="sub">ahead / happened</div></div>
<div class="cols">
  <div class="side">
    <div class="sh">ahead<span>${ctx.weekSlots} slots</span></div>
    ${ctx.days
      .map(
        (d) =>
          `<div class="dc${d.isLive ? ' live' : ''}"><span class="dw">${d.dow3}</span><b>${d.day}</b><i>${d.fares ? `${d.fares} fares` : `${d.slotCount} obs`}</i><em>${dayValue(d)}</em></div>`,
      )
      .join('')}
  </div>
  <div class="side">
    <div class="sh">happened<span>${ctx.log.recent.length}</span></div>
    ${groups
      .map(
        (g) =>
          `<div class="le ${esc(g.state)}"><b>${esc(g.dest)}</b><span>${esc(KIND[g.kind] || g.kind)}${g.n > 1 ? ` ${g.n}×` : ''}</span><i>${esc(hhmmOf(g.at))}</i><em>${esc(STATE[g.state] || g.state)}</em></div>`,
      )
      .join('') || '<div class="none">Nothing fired.</div>'}
  </div>
</div>
<div class="pairbar"><span class="k">pair</span> ${(() => {
    const out = (ctx.dates[0] && ctx.dates[0].rows && ctx.dates[0].rows[0]) || null;
    const leg = out && ctx.days[1].slots.find((s) => s.dest === out.dest);
    return out
      ? `out <b>${esc((out.dep || '').slice(11, 16))} ${esc(out.dest)} ${esc(money(out.allin))}</b> · back <b>${leg ? `${esc(leg.dep)} observed ${esc(String(leg.n))}×` : 'nothing observed'}</b>`
      : 'no bookable departure today';
  })()}</div>`;
  return doc({
    title: '11 · Two clocks',
    body,
    css: `
.cols{display:grid;grid-template-columns:1fr 1fr}
.side{border-right:1px solid var(--rule);min-width:0}
.side:last-child{border-right:0}
.sh{display:flex;justify-content:space-between;padding:6px 10px;background:var(--ink2);border-bottom:1px solid var(--rule);font-size:8px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
.dc{display:grid;grid-template-columns:26px 1fr auto;gap:2px 5px;padding:7px 10px;border-bottom:1px solid var(--rule)}
.dc .dw{font-size:7.5px;color:var(--dim);letter-spacing:.06em;grid-row:1}
.dc b{font-size:11px;font-weight:400}
.dc i{font-style:normal;font-size:7.5px;color:var(--faint);grid-column:2}
.dc em{font-style:normal;font-size:10px;color:var(--mut);grid-row:1 / span 2;align-self:center}
.dc.live em{color:var(--acid)}
.dc.live b{color:var(--fg)}
.le{display:grid;grid-template-columns:1fr auto;gap:1px 4px;padding:7px 10px;border-bottom:1px solid var(--rule)}
.le b{font-size:10.5px;font-weight:500;letter-spacing:.04em}
.le span{font-size:7.5px;color:var(--mut);grid-column:1}
.le i{font-style:normal;font-size:8px;color:var(--faint)}
.le em{font-style:normal;font-size:7px;text-transform:uppercase;letter-spacing:.05em;color:var(--dim);grid-column:2;text-align:right}
.le.dead em,.le.expired em{color:var(--red)}
.le.pending em{color:var(--amber)}
.none{padding:12px 10px;font-size:8.5px;color:var(--dim)}
.pairbar{border-top:1px solid var(--rule2);padding:10px 14px 14px;font-size:9.5px;line-height:1.6;color:var(--mut)}
.pairbar b{font-weight:400;color:var(--fg)}`,
    foot: 'Left is what is still bookable or observed; right is what the notifier actually did. Neither column is a prediction.',
  });
}

export const MINE = [
  { id: 'm7', n: 7, name: 'Deck, extended', src: 'ours', render: deckWeek, why: 'Draft A plus the week: three doors, a seven-day rail, date chips and a coalesced log.' },
  { id: 'm8', n: 8, name: 'Shelf', src: 'ours', render: shelf, why: 'The board stays whole; week, pair and log live in a shelf that rises from the bottom.' },
  { id: 'm9', n: 9, name: 'Grid with receipts', src: 'ours', render: gridEvidence, why: 'Their matrix, but every cell can be opened to the observation behind it.' },
  { id: 'm10', n: 10, name: 'One clock', src: 'ours', render: spine, why: 'Departures and alert receipts on a single time axis, grouped by day.' },
  { id: 'm11', n: 11, name: 'Two clocks', src: 'ours', render: twoClocks, why: 'Ahead on the left, happened on the right, pair underneath: two kinds of time side by side.' },
];
