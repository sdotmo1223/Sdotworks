// Their six structures, rebuilt on our facts.
//
// Each is recognisably the option it came from — same skeleton, same reading order —
// with one substitution that runs through all of them: wherever the original printed
// a 0-100 "score", this prints the count it would have been computed from. A score is
// a fare with no receipt; `seen 4 times` is the receipt.
import { doc, esc, money, LIVE_NOTE, SCHEDULE_NOTE } from './tokens.mjs';
import { slotPhrase } from './data.mjs';

const firstLive = (ctx) => {
  const i = ctx.days.findIndex((d) => d.isLive);
  return i < 0 ? 0 : i;
};

const cellValue = (d) =>
  d.fares ? money(Math.min(...d.rows.map((r) => Number(r.allin)).filter(Number.isFinite))) : d.slotCount ? String(d.slotCount) : '';

// ---- 1. Week Strip ---------------------------------------------------------
export function weekStrip(ctx) {
  const sel = firstLive(ctx);
  const live = ctx.days.filter((d) => d.isLive).length;
  const body = `
<div class="hd"><h1>RDU · GOWILD</h1><div class="sub">7 days · ${live} live</div></div>
<div class="rail" id="rail">${ctx.days
    .map(
      (d, i) =>
        `<button class="c${d.isLive ? ' live' : ' sched'}${i === sel ? ' sel' : ''}" data-i="${i}"><span class="dw">${d.dow3}</span><b>${d.day}</b><span class="v">${cellValue(d) || '—'}</span></button>`,
    )
    .join('')}</div>
<div class="band"><span id="bandDay"></span><span id="bandMeta"></span></div>
<div class="list" id="list"></div>
<div class="pair"><span class="k">pair</span><div class="pv"><span id="pairOut">—</span><span class="go" id="pairBack">—</span></div></div>`;
  const data = {
    days: ctx.days.map((d) => ({
      dow3: d.dow3,
      day: d.day,
      isLive: d.isLive,
      slots: d.slotCount,
      // A clock, never the ISO stamp: `2026-11-14 17:26:00` is a database field, and
      // reading it as a departure time is how a page starts looking like a log file.
      rows: d.rows.map((r) => ({ t: String(r.dep || '').slice(11, 16), dest: r.dest, fare: money(r.allin), seats: r.seats })),
      obs: d.slots.map((s) => ({ t: s.dep, dest: s.dest, n: s.n })),
    })),
    sel,
  };
  const js = `var S=window.REEL,D=S.days;
function rows(i){var d=D[i],h='';
if(d.rows.length){for(var j=0;j<d.rows.length;j++){var r=d.rows[j];
h+='<div class="row"><span class="t">'+r.t+'</span><span class="dd">'+r.dest+'<i>'+(r.seats===0?'sold out':'seat '+(r.seats==null?'n/a':r.seats))+'</i></span><span class="p">'+r.fare+'</span></div>';}}
else if(d.obs.length){for(var k=0;k<d.obs.length;k++){var o=d.obs[k];
h+='<div class="row obs"><span class="t">'+o.t+'</span><span class="dd">'+o.dest+'<i>no fare yet</i></span><span class="n">seen '+o.n+'×</span></div>';}}
else{h='<div class="empty">Nothing observed for this day yet. The collector has not looked at it, which is not the same as Frontier having nothing.</div>';}
return h;}
function pick(i){var d=D[i];S.sel=i;var c=document.querySelectorAll('.c');
for(var j=0;j<c.length;j++)c[j].className='c'+(D[j].isLive?' live':' sched')+(j===i?' sel':'');
document.getElementById('list').innerHTML=rows(i);
document.getElementById('bandDay').textContent=d.dow3+' '+d.day+(d.isLive?' · live':' · schedule only');
document.getElementById('bandMeta').textContent=d.isLive?'estimated all-in · $50 ceiling':d.slots+' observed slot'+(d.slots===1?'':'s');
var out=d.rows[0]?d.rows[0].t+' '+d.rows[0].dest:'—';
document.getElementById('pairOut').textContent='out '+out;
var back=d.obs[0]?d.obs[0].t+' '+d.obs[0].dest+' seen '+d.obs[0].n+'×':'no return observed';
document.getElementById('pairBack').textContent=back;}
document.getElementById('rail').addEventListener('click',function(e){var b=e.target.closest('.c');if(b)pick(+b.getAttribute('data-i'));});
pick(S.sel);`;
  return doc({
    title: '1 · Week strip',
    body,
    data,
    js,
    css: `
.rail{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));border-bottom:1px solid var(--rule)}
.c{background:none;border:0;border-right:1px solid var(--rule);padding:8px 1px 7px;color:var(--fg);font:inherit;display:flex;flex-direction:column;align-items:center;gap:2px;position:relative}
.c:last-child{border-right:0}
.c .dw{font-size:8px;color:var(--dim);letter-spacing:.08em}
.c b{font-size:13px;font-weight:500}
.c .v{font-size:9px;color:var(--acid)}
.c.sched .v{color:var(--mut)}
.c.sched b{color:var(--mut)}
.c.sched::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(135deg,transparent 0 6px,#ffffff07 6px 7px);pointer-events:none}
.c.sel{box-shadow:inset 0 -2px 0 var(--acid)}
.band{display:flex;justify-content:space-between;padding:6px 14px;background:var(--ink2);border-bottom:1px solid var(--rule);font-size:8px;letter-spacing:.1em;text-transform:uppercase;color:var(--mut)}
.list{padding-bottom:4px}
.row{display:grid;grid-template-columns:52px 1fr auto;gap:10px;padding:9px 14px;border-bottom:1px solid var(--rule);align-items:center}
.row .t{color:var(--mut);font-size:11px}
.row .dd{font-size:12.5px;letter-spacing:.05em}
.row .dd i{display:block;font-style:normal;font-size:8px;color:var(--faint);margin-top:2px}
.row .p{color:var(--acid);font-size:12.5px}
.row .n{color:var(--mut);font-size:10px}
.empty{padding:16px 14px;color:var(--dim);font-size:10px;line-height:1.65}
.pair{border-top:1px solid var(--rule);padding:9px 14px 12px;background:var(--ink2)}
.pv{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:5px;font-size:10px}
.go{border:1px solid var(--rule2);padding:3px 6px;font-size:8px;color:var(--mut)}`,
    foot: `${SCHEDULE_NOTE} ${LIVE_NOTE}`,
  });
}

// ---- 2. Pair Builder -------------------------------------------------------
export function pairBuilder(ctx) {
  const di = firstLive(ctx);
  const day = ctx.days[di] || ctx.days[0];
  const back = ctx.days[di + 1] || day;
  const out = day.rows.slice(0, 6);
  const body = `
<div class="hd"><h1>Build a round trip</h1><div class="sub">${day.dow3} ${day.day} → ${back.dow3} ${back.day}</div></div>
<div class="pnote">A pair is only as good as its weaker leg. Nothing here is scored: the legs are laid side by side and each states what is behind it.</div>
<div class="cols">
  <div class="col"><div class="ch"><span>out</span><b>${day.dow3} ${day.day}</b></div><div class="cb" id="cbOut">${out
    .map(
      (r, i) =>
        `<button class="card${i === 0 ? ' on' : ''}" data-dest="${esc(r.dest)}" data-t="${esc(String(r.dep || '').slice(11, 16))}" data-fare="${esc(money(r.allin))}"><span class="cd">${esc(r.dest)}</span><span class="cm">${esc((r.dep || '').slice(11, 16))} · ${money(r.allin)}</span></button>`,
    )
    .join('') || '<div class="cbEmpty">No live fare on this day.</div>'}</div></div>
  <div class="col"><div class="ch"><span>back</span><b>${back.dow3} ${back.day}</b></div><div class="cb" id="cbBack"></div></div>
</div>
<div class="verdict"><div class="k">pair</div><div id="vd">—</div></div>`;
  const data = {
    back: back.date,
    slots: back.slots.map((s) => ({ dest: s.dest, dep: s.dep, n: s.n, conf: s.confidence, ph: slotPhrase(s) })),
    dayLabel: `${day.dow3} ${day.day}`,
    backLabel: `${back.dow3} ${back.day}`,
  };
  const js = `var D=window.REEL,cur=null;
function backRows(dest){var h='';var list=D.slots.filter(function(s){return s.dest===dest.conv;});
if(!list.length)return '<div class="cbEmpty">No departure observed on this weekday for '+dest.conv+'. Schedule-only leg, no fare.</div>';
for(var i=0;i<list.length;i++){var s=list[i];
h+='<button class="card"><span class="cd">'+s.dest+'</span><span class="cm">'+s.dep+' · '+s.ph+'</span><span class="cc '+s.conf+'">'+s.conf+'</span></button>';}
return h;}
function pick(el){var all=document.querySelectorAll('#cbOut .card');
for(var i=0;i<all.length;i++)all[i].className='card';
el.className='card on';var d={conv:el.getAttribute('data-dest')};
document.getElementById('cbBack').innerHTML=backRows(d);
var list=D.slots.filter(function(s){return s.dest===d.conv;});
var best=list[0];
document.getElementById('vd').textContent='out '+d.conv+' '+el.getAttribute('data-t')+' '+el.getAttribute('data-fare')+' · back '+(best?best.dep+' seen '+best.n+'× ('+best.conf+')':'nothing observed');
}
var cards=document.querySelectorAll('#cbOut .card');
for(var i=0;i<cards.length;i++)cards[i].addEventListener('click',function(){pick(this);});
if(cards[0])pick(cards[0]);`;
  return doc({
    title: '2 · Pair builder',
    body,
    data,
    js,
    css: `
.pnote{padding:9px 14px;font-size:9px;color:var(--mut);line-height:1.6;border-bottom:1px solid var(--rule)}
.cols{display:grid;grid-template-columns:1fr 1fr;min-height:340px}
.col{border-right:1px solid var(--rule);display:flex;flex-direction:column}
.col:last-child{border-right:0}
.ch{display:flex;justify-content:space-between;padding:6px 10px;background:var(--ink2);border-bottom:1px solid var(--rule);font-size:8px;letter-spacing:.12em;text-transform:uppercase;color:var(--dim)}
.ch b{color:var(--fg);font-weight:500}
.cb{flex:1}
.card{display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid var(--rule);padding:9px 10px;color:var(--fg);font:inherit;position:relative}
.card.on{background:#181607;box-shadow:inset 2px 0 0 var(--acid)}
.cd{display:block;font-size:12.5px;letter-spacing:.05em}
.cm{display:block;font-size:8.5px;color:var(--mut);margin-top:3px}
.cc{position:absolute;right:8px;top:9px;font-size:7.5px;letter-spacing:.06em;color:var(--faint);text-transform:uppercase}
.cc.established{color:var(--acid)}
.cc.repeated{color:var(--amber)}
.cbEmpty{padding:12px 10px;font-size:9px;color:var(--dim);line-height:1.6}
.verdict{border-top:1px solid var(--rule);padding:10px 14px 14px;background:var(--ink2)}
.verdict #vd{margin-top:5px;font-size:10.5px;color:var(--fg)}`,
    foot: `${SCHEDULE_NOTE} ${LIVE_NOTE}`,
  });
}

// ---- 3. Ledger -------------------------------------------------------------
export function ledgerGrid(ctx) {
  const cells = (r) =>
    ctx.days
      .map((d) => {
        const live = d.rows.find((x) => String(x.dest).toUpperCase() === r.dest);
        if (live) return `<span class="cl live">${money(live.allin)}</span>`;
        const slot = (r.byDow[String(d.dow)] || [])[0];
        if (slot) return `<span class="cl obs" title="${esc(slotPhrase(slot))}">${slot.n}</span>`;
        return '<span class="cl none">—</span>';
      })
      .join('');
  const body = `
<div class="hd"><h1>RDU · Ledger</h1><div class="sub">${ctx.routes.length} routes · 7 days</div></div>
<div class="gh"><span>route</span>${ctx.days.map((d) => `<span class="${d.isLive ? 'lv' : ''}">${d.day}</span>`).join('')}</div>
<div id="g">${ctx.routes
    .map(
      (r) =>
        `<div class="gr"><span class="rt">${r.dest}</span>${cells(r)}</div>`,
    )
    .join('')}</div>
<div class="leg"><span><b>&#36;</b> live fare</span><span><b>3</b> times observed</span><span><b>—</b> never observed</span></div>
<div class="lfoot">Days 1-2 are the board's own window. The rest is the schedule ledger: departure times already seen on that weekday, counted. A fare never appears on a day the collector did not ask about.</div>`;
  return doc({
    title: '3 · Ledger',
    body,
    css: `
.gh,.gr{display:grid;grid-template-columns:52px repeat(7,minmax(0,1fr));border-bottom:1px solid var(--rule)}
.gh{background:var(--ink2)}
.gh span{padding:6px 0;text-align:center;font-size:8px;color:var(--dim);letter-spacing:.08em}
.gh span:first-child{text-align:left;padding-left:10px;font-size:7px}
.gh .lv{color:var(--fg)}
.gr .rt{padding:9px 0 9px 10px;font-size:11px;letter-spacing:.06em;border-right:1px solid var(--rule)}
.cl{display:flex;align-items:center;justify-content:center;height:31px;font-size:9.5px;border-right:1px solid var(--rule)}
.cl:last-child{border-right:0}
.cl.live{color:var(--acid)}
.cl.obs{color:var(--mut)}
.cl.none{color:#302f28}
.leg{display:flex;gap:12px;padding:8px 12px;border-bottom:1px solid var(--rule);font-size:8px;color:var(--mut)}
.leg b{color:var(--fg);font-weight:500}
.lfoot{padding:10px 12px 14px;font-size:8.5px;color:var(--dim);line-height:1.65}`,
    foot: `${SCHEDULE_NOTE} ${LIVE_NOTE}`,
  });
}

// ---- 4. Heatmap ------------------------------------------------------------
const BANDS = [
  { label: '05–08', from: 5, to: 8 },
  { label: '08–11', from: 8, to: 11 },
  { label: '11–14', from: 11, to: 14 },
  { label: '14–17', from: 14, to: 17 },
  { label: '17–20', from: 17, to: 20 },
  { label: '20–23', from: 20, to: 24 },
];
export function heatmap(ctx) {
  const withSlots = ctx.routes.filter((r) => Object.keys(r.byDow).length);
  const route = withSlots[0] || ctx.routes[0];
  const body = `
<div class="hd"><h1>Pattern · <span id="rn">${esc(route ? route.dest : '—')}</span></h1><div class="sub">band × day · times observed</div></div>
<div class="sel" id="sel">${withSlots
    .map((r, i) => `<button class="rb${i === 0 ? ' on' : ''}" data-d="${r.dest}">${r.dest}</button>`)
    .join('') || '<span class="k">no route has an observed departure yet</span>'}</div>
<div class="mx" id="mx"></div>
<div class="leg"><span class="k">legend</span><i class="q1"></i><i class="q2"></i><i class="q3"></i><span>1 · 2 · 3+ times seen</span><i class="q0"></i><span>nothing</span></div>
<div class="top"><div class="k">best observed slots</div><div id="top"></div></div>`;
  const data = {
    routes: withSlots.map((r) => ({
      dest: r.dest,
      obs: r.observations,
      byDow: r.byDow,
    })),
    bands: BANDS,
    days: ctx.days.map((d) => ({ dow: String(d.dow), day: d.day, dow3: d.dow3 })),
  };
  const js = `var D=window.REEL;
function render(dest){var r=null;
for(var i=0;i<D.routes.length;i++)if(D.routes[i].dest===dest)r=D.routes[i];
if(!r)return;
document.getElementById('rn').textContent=dest;
var h='<div class="mh"><span></span>';
for(var j=0;j<D.days.length;j++)h+='<span>'+D.days[j].day+'</span>';
h+='</div>';
for(var b=0;b<D.bands.length;b++){var bd=D.bands[b];
h+='<div class="mr"><span>'+bd.label+'</span>';
for(var j2=0;j2<D.days.length;j2++){var slots=r.byDow[D.days[j2].dow]||[],n=0;
for(var k=0;k<slots.length;k++){var hh=+slots[k].dep.slice(0,2);if(hh>=bd.from&&hh<bd.to)n+=slots[k].n;}
h+='<i class="'+(n?'q'+(n>3?3:n):'q0')+'">'+(n||'')+'</i>';}
h+='</div>';}
document.getElementById('mx').innerHTML=h;
var all=[];var ks=Object.keys(r.byDow);
for(var m=0;m<ks.length;m++){var s=r.byDow[ks[m]];for(var q=0;q<s.length;q++)all.push(s[q]);}
all.sort(function(a,b){return b.n-a.n;});
var t='';
for(var p=0;p<all.length&&p<3;p++)t+='<div class="tr"><span>'+all[p].weekday+' '+all[p].dep+'</span><b>'+all[p].n+'×</b><span class="cd">'+all[p].confidence+'</span></div>';
document.getElementById('top').innerHTML=t||'<div class="tr">nothing observed yet</div>';
document.getElementById('top').insertAdjacentHTML('beforeend','<div class="tn">'+r.obs+' observations across '+r.dest+' in the last 14 days</div>');
}
document.getElementById('sel').addEventListener('click',function(e){var b=e.target.closest('.rb');if(!b)return;
var all=document.querySelectorAll('.rb');for(var i=0;i<all.length;i++)all[i].className='rb';
b.className='rb on';render(b.getAttribute('data-d'));});
if(D.routes[0])render(D.routes[0].dest);`;
  return doc({
    title: '4 · Heatmap',
    body,
    data,
    js,
    css: `
.sel{display:flex;gap:6px;overflow:auto;padding:8px 12px;border-bottom:1px solid var(--rule)}
.rb{background:none;border:1px solid var(--rule2);color:var(--mut);font:inherit;font-size:9px;padding:4px 8px;letter-spacing:.06em;flex:0 0 auto}
.rb.on{background:var(--fg);color:var(--ink);border-color:var(--fg);font-weight:700}
.mx{padding:10px 12px 6px}
.mh,.mr{display:grid;grid-template-columns:40px repeat(7,1fr);gap:2px}
.mh span{font-size:8px;color:var(--dim);text-align:center}
.mr span{font-size:8.5px;color:var(--faint);align-self:center}
.mr i{height:24px;display:flex;align-items:center;justify-content:center;font-size:9px;font-style:normal;color:var(--ink);font-weight:700}
.q0{background:#16160f;color:#302f28!important}
.q1{background:#3f3216;color:#c9b47a!important}
.q2{background:#8a5f16}
.q3{background:var(--acid)}
.leg{display:flex;align-items:center;gap:6px;padding:2px 12px 12px;font-size:8px;color:var(--mut)}
.leg i{width:14px;height:9px;display:inline-block}
.leg .k{margin-right:4px}
.top{border-top:1px solid var(--rule);padding:10px 14px 14px}
.tr{display:flex;gap:10px;align-items:baseline;padding:6px 0;border-bottom:1px solid var(--rule);font-size:10.5px}
.tr b{color:var(--acid);font-weight:500;margin-left:auto}
.tr .cd{font-size:8px;color:var(--faint);text-transform:uppercase}
.tn{padding-top:7px;font-size:8px;color:var(--faint)}`,
    foot: `${SCHEDULE_NOTE} A band cell counts observations, never a probability.`,
  });
}

// ---- 5. Release / schedule timeline ---------------------------------------
export function timeline(ctx) {
  const evs = [];
  for (const d of ctx.days) {
    for (const r of d.rows) {
      evs.push({ at: String(r.dep || ''), date: d.date, dest: r.dest, fare: money(r.allin), live: true, dow3: d.dow3, day: d.day });
    }
  }
  for (const s of ctx.timing) {
    if (!s.confident || s.medianHour == null) continue;
    evs.push({ release: true, date: ctx.today, dest: s.dest, hour: s.medianHour, samples: s.samples, lead: s.medianLead });
  }
  evs.sort((a, b) => String(a.at || '').localeCompare(String(b.at || '')));
  const firstOpen = (ctx.timing || []).filter((s) => s.confident).sort((a, b) => a.medianHour - b.medianHour)[0] || null;
  const body = `
<div class="hd"><h1>Release windows</h1><div class="sub">when to look</div></div>
<div class="now"><span class="k">now</span><b>${ctx.timing.filter((s) => s.confident).length} routes with an established release hour</b></div>
<div class="tl">${evs
    .slice(0, 26)
    .map((e) =>
      e.release
        ? `<div class="ev rel"><span class="when">${String(e.hour).padStart(2, '0')}:00 median · ${e.samples} timed sightings${e.lead != null ? ` · ${e.lead}h lead` : ''}</span><div class="body"><span class="r">${esc(e.dest)} releases around ${String(e.hour).padStart(2, '0')}:00</span></div></div>`
        : `<div class="ev live"><span class="when">${esc(e.dow3)} ${e.day} · ${esc((e.at || '').slice(11, 16))}</span><div class="body"><span class="r">${esc(e.dest)} · ${esc(e.fare)}</span><span class="m">live fare, estimated all-in</span></div></div>`,
    )
    .join('')}</div>
<div class="footInside">${firstOpen ? `Next expected release: ${String(firstOpen.medianHour).padStart(2, '0')}:00 (${firstOpen.dest}, median of ${firstOpen.samples}).` : `No route has enough timed sightings to name a release hour yet. The counts climb as the sweeps run; until then this page shows only what departed.`}</div>`;
  return doc({
    title: '5 · Release timeline',
    body,
    css: `
.now{padding:10px 14px;border-bottom:1px solid var(--rule);display:flex;gap:8px;align-items:baseline}
.now b{font-size:9.5px;color:var(--mut);font-weight:400}
.tl{padding:8px 14px 4px 30px;position:relative}
.tl::before{content:"";position:absolute;left:14px;top:0;bottom:0;width:1px;background:var(--rule)}
.ev{position:relative;padding:0 0 13px 10px}
.ev::before{content:"";position:absolute;left:-21px;top:4px;width:7px;height:7px;border-radius:50%;background:var(--ink);border:1px solid var(--dim)}
.ev.live::before{border-color:var(--acid);background:var(--acid)}
.ev.rel::before{border-color:var(--amber)}
.when{display:block;font-size:8px;letter-spacing:.08em;color:var(--dim);text-transform:uppercase}
.body{margin-top:3px}
.body .r{font-size:11.5px;letter-spacing:.03em}
.body .m{display:block;font-size:8px;color:var(--faint);margin-top:2px}
.footInside{padding:8px 14px 14px;font-size:9px;color:var(--mut);line-height:1.6}`,
    foot: `${SCHEDULE_NOTE} Release hours are medians of timed sightings, censored against the sweep clock.`,
  });
}

// ---- 6. Study --------------------------------------------------------------
export function study(ctx) {
  const max = Math.max(1, ...ctx.days.map((d) => d.slotCount));
  const pts = ctx.days.map((d, i) => {
    const x = (380 / 6) * i;
    const y = 110 - (d.slotCount / max) * 90;
    return `${Math.round(x)},${Math.round(y)}`;
  });
  const sel = firstLive(ctx);
  const body = `
<div class="hd"><h1>RDU · Study</h1><div class="sub">observed slots per day</div></div>
<div class="chart"><svg viewBox="0 0 380 120" preserveAspectRatio="none">
<path d="M${pts.join(' L')} L380,120 L0,120 Z" fill="rgba(217,242,77,.12)"/>
<path d="M${pts.join(' L')}" fill="none" stroke="#d9f24d" stroke-width="1.5"/>
${ctx.days.map((d, i) => `<circle cx="${Math.round((380 / 6) * i)}" cy="${Math.round(110 - (d.slotCount / max) * 90)}" r="${d.isLive ? 3 : 2}" fill="${d.isLive ? '#d9f24d' : '#6b6658'}"/>`).join('')}
</svg></div>
<div class="axis" id="axis">${ctx.days.map((d, i) => `<button class="ax${i === sel ? ' on' : ''}" data-i="${i}">${d.dow3}<b>${d.day}</b></button>`).join('')}</div>
<div class="stat"><div><b>${ctx.weekFares}</b><span>live fares</span></div><div><b>${ctx.weekSlots}</b><span>observed slots</span></div><div><b>${ctx.routes.filter((r) => r.observations).length}</b><span>routes with data</span></div></div>
<div class="dl" id="dl"></div>`;
  const data = { sel, days: ctx.days.map((d) => ({ live: d.isLive, rows: d.rows.map((r) => ({ t: (r.dep || '').slice(11, 16), dest: r.dest, fare: money(r.allin) })), obs: d.slots.map((s) => ({ t: s.dep, dest: s.dest, n: s.n })), dow3: d.dow3, day: d.day })) };
  const js = `var D=window.REEL;
function draw(i){var d=D.days[i],h='';
var ax=document.querySelectorAll('.ax');for(var j=0;j<ax.length;j++)ax[j].className='ax'+(j===i?' on':'');
if(d.rows.length){for(var k=0;k<d.rows.length;k++){var r=d.rows[k];h+='<div class="r"><span>'+r.t+'</span><b>'+r.dest+'</b><i>'+r.fare+'</i></div>';}}
if(!d.rows.length){for(var m=0;m<d.obs.length;m++){var o=d.obs[m];h+='<div class="r obs"><span>'+o.t+'</span><b>'+o.dest+'</b><i>seen '+o.n+'×</i></div>';}}
if(!h)h='<div class="cold">'+(d.dow3+' '+d.day)+' has no observation yet. Nothing is drawn for it, which is not the same as nothing having departed.</div>';
document.getElementById('dl').innerHTML=h;}
document.getElementById('axis').addEventListener('click',function(e){var b=e.target.closest('.ax');if(b)draw(+b.getAttribute('data-i'));});
draw(D.sel);`;
  return doc({
    title: '6 · Study',
    body,
    data,
    js,
    css: `
.chart{padding:10px 14px 0}
.chart svg{width:100%;height:112px;display:block}
.axis{display:grid;grid-template-columns:repeat(7,1fr);padding:4px 14px 10px;border-bottom:1px solid var(--rule)}
.ax{background:none;border:0;color:var(--mut);font:inherit;font-size:8px;letter-spacing:.06em;display:flex;flex-direction:column;align-items:center;gap:2px}
.ax b{font-size:11px;font-weight:500;color:var(--fg)}
.ax.on b{color:var(--acid)}
.stat{display:grid;grid-template-columns:repeat(3,1fr);border-bottom:1px solid var(--rule)}
.stat div{padding:9px 8px;text-align:center;border-right:1px solid var(--rule)}
.stat div:last-child{border-right:0}
.stat b{display:block;font-size:16px;font-weight:500;color:var(--acid)}
.stat span{font-size:7.5px;letter-spacing:.1em;text-transform:uppercase;color:var(--dim)}
.dl{padding:4px 0 8px}
.r{display:grid;grid-template-columns:46px 1fr auto;gap:8px;padding:8px 14px;border-bottom:1px solid var(--rule);align-items:center;font-size:11px}
.r span{color:var(--mut)}
.r b{font-weight:500;letter-spacing:.05em}
.r i{font-style:normal;color:var(--acid);font-size:11px}
.r.obs i{color:var(--mut)}
.cold{padding:14px;font-size:9.5px;color:var(--dim);line-height:1.65}`,
    foot: `The curve is a count of observed departures, not a likelihood and not a fare. ${LIVE_NOTE}`,
  });
}

export const THEIRS = [
  { id: 't1', n: 1, name: 'Week strip', src: 'theirs', render: weekStrip, why: 'The week is the fixed frame; live fares and observed slots share one rail.' },
  { id: 't2', n: 2, name: 'Pair builder', src: 'theirs', render: pairBuilder, why: 'Out and back side by side, each leg stating its own evidence.' },
  { id: 't3', n: 3, name: 'Ledger', src: 'theirs', render: ledgerGrid, why: 'Every route by every day at once; 98 cells, no horizontal scroll.' },
  { id: 't4', n: 4, name: 'Heatmap', src: 'theirs', render: heatmap, why: 'One route, the week, shaded by how often each time was seen.' },
  { id: 't5', n: 5, name: 'Release timeline', src: 'theirs', render: timeline, why: 'A spine ordered from now: what departs, and when fares tend to appear.' },
  { id: 't6', n: 6, name: 'Study', src: 'theirs', render: study, why: 'The week as one curve, with the selected day beneath it.' },
];
