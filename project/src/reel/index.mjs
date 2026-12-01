// The reel: eleven structures, one switcher.
//
// Each variant is its own document in an iframe, not a panel in one document. That is
// deliberate: eleven client scripts sharing a page would share ids, history and
// scroll, and a broken one would take the others with it. An iframe is the isolation
// the comparison needs, and it is same-origin, so nothing is fetched anywhere.
//
// `base` is where the variant documents live: `/reel` on the public origin, or
// `/s/<token>/ui` inside the installed app. Same code, same pages; only the prefix
// differs, because a link that leaves the app's scope leaves the app.
import { THEIRS } from './theirs.mjs';
import { MINE } from './mine.mjs';

export const REEL = [...THEIRS, ...MINE];

export function reelVariant(path) {
  // Accepts "t3", "3", "v3" or "m7" so a typed URL is not a guessing game.
  const key = String(path || '').replace(/^v/, '');
  const n = Number(key);
  return REEL.find((v) => v.id === path || v.n === n || v.id === `t${n}` || v.id === `m${n}`) || null;
}

export function reelShell(ctx, startId = null, base = '/reel') {
  const startIdx = REEL.findIndex((v) => v.id === startId);
  const start = startIdx < 0 ? 0 : startIdx;
  const list = REEL.map((v) => ({ id: v.id, n: v.n, name: v.name, src: v.src, why: v.why }));
  const options = (src) =>
    list
      .filter((v) => v.src === src)
      .map((v) => `<option value="${v.id}">${v.n}. ${v.name}</option>`)
      .join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="color-scheme" content="dark">
<title>UI reel</title>
<style>
:root{--ink:#0a0a09;--fg:#f4f0e5;--acid:#d9f24d;--mut:#9a9485;--dim:#6b6658;--rule:#26251f;--amber:#f0a72e}
*{box-sizing:border-box;margin:0;padding:0}
html,body{height:100%;background:var(--ink);color:var(--fg);font:11px/1.4 ui-monospace,'SF Mono',SFMono-Regular,Menlo,monospace;overscroll-behavior:none}
body{display:flex;flex-direction:column;height:100dvh}
.bar{display:flex;align-items:center;gap:6px;padding:7px 8px;border-bottom:1px solid var(--rule);background:#0e0e0c}
.bar button{background:none;border:1px solid var(--rule);color:var(--fg);font:inherit;font-size:13px;line-height:1;padding:7px 10px}
.bar button:active{background:#1b1a10}
#pick{flex:1;min-width:0;background:#141412;color:var(--fg);border:1px solid var(--rule2);
      font:inherit;font-size:11px;padding:8px 6px;appearance:none}
#count{font-size:8px;letter-spacing:.1em;color:var(--dim);padding:0 2px;white-space:nowrap}
#why{padding:5px 10px;border-bottom:1px solid var(--rule);background:#0b0b0a;font-size:8px;line-height:1.5;color:var(--mut);max-height:34px;overflow:hidden}
iframe{flex:1;width:100%;border:0;background:var(--ink)}
.dock{display:flex;gap:3px;padding:6px 6px 8px;border-top:1px solid var(--rule);background:#0e0e0c;overflow-x:auto}
.dn{flex:0 0 auto;min-width:32px;padding:9px 0;background:none;border:1px solid var(--rule);color:var(--mut);font:inherit;font-size:10px}
.dn.on{background:var(--acid);border-color:var(--acid);color:var(--ink);font-weight:700}
.dn.theirs{border-style:dashed}
</style></head><body>
<div class="bar"><button id="prev" aria-label="Previous">&#8249;</button>
<select id="pick" aria-label="Choose a UI"><optgroup label="Their structures">${options('theirs')}</optgroup><optgroup label="Ours">${options('ours')}</optgroup></select>
<span id="count">1/11</span>
<button id="next" aria-label="Next">&#8250;</button></div>
<div id="why"></div>
<iframe id="fr" title="Variant" src="about:blank"></iframe>
<div class="dock" id="dock"></div>
<script>
var V=${JSON.stringify(list)},BASE=${JSON.stringify(base)},cur=${start},fr=document.getElementById('fr'),
    dock=document.getElementById('dock'),pick=document.getElementById('pick');
for(var i=0;i<V.length;i++){(function(n){var b=document.createElement('button');
b.className='dn'+(V[n].src==='theirs'?' theirs':'');b.textContent=V[n].n;
b.addEventListener('click',function(){go(n);});dock.appendChild(b);})(i);}
function go(i){if(i<0)i=V.length-1;if(i>=V.length)i=0;cur=i;var v=V[i];
fr.src=BASE+'/'+v.id;
pick.value=v.id;
document.getElementById('count').textContent=(i+1)+'/'+V.length;
document.getElementById('why').textContent=v.why;
var b=dock.querySelectorAll('.dn');for(var j=0;j<b.length;j++)b[j].className='dn'+(V[j].src==='theirs'?' theirs':'')+(j===i?' on':'');
b[i].scrollIntoView({block:'nearest',inline:'center'});
try{localStorage.setItem('reel:last',v.id);}catch(e){}}
pick.addEventListener('change',function(){for(var k=0;k<V.length;k++)if(V[k].id===pick.value){go(k);return;}});
document.getElementById('prev').addEventListener('click',function(){go(cur-1);});
document.getElementById('next').addEventListener('click',function(){go(cur+1);});
document.addEventListener('keydown',function(e){if(e.key==='ArrowRight')go(cur+1);if(e.key==='ArrowLeft')go(cur-1);});
var x0=null;
fr.addEventListener('load',function(){try{var d=fr.contentDocument;if(!d)return;
d.addEventListener('touchstart',function(e){x0=e.touches[0].clientX;},{passive:true});
d.addEventListener('touchend',function(e){if(x0===null)return;var dx=e.changedTouches[0].clientX-x0;x0=null;
if(dx<-60)go(cur+1);else if(dx>60)go(cur-1);},{passive:true});}catch(err){}});
// A link may name a variant (v=7 or v=m7), and that beats the last visit remembered
// in localStorage: handing somebody "look at 7" has to open 7.
var want=null;try{want=new URLSearchParams(location.search).get('v');}catch(e){}
var saved=null;try{saved=localStorage.getItem('reel:last');}catch(e){}
var pickId=want||saved;
if(pickId){var k=-1;for(var z=0;z<V.length;z++)if(V[z].id===pickId||String(V[z].n)===pickId)k=z;if(k>=0)cur=k;}
go(cur);
</script></body></html>`;
}
