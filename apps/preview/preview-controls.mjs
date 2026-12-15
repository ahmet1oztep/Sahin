// Native accessible disclosure menus, direct URL choices, no JavaScript or external assets.
import {designs,themes,queryFor} from "./designs.mjs";
const esc=x=>String(x).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const svg=paths=>'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths+'</svg>';
const icons={
 executive:svg('<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M10 9v12M14 17v-4M17 17v-2"/>'),
 compact:svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 8h18M3 12h18M3 16h18M9 8v12M15 8v12"/>'),
 focus:svg('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>'),
 industrial:svg('<path d="M3 20V9l6 3V7l6 4V4h4l2 16zM7 16h2m3 0h2m3 0h2"/>'),
 classic:svg('<rect x="3" y="4" width="18" height="16" rx="1"/><path d="M3 8h18M6 6h1m2 0h1M6 11h5m-5 3h12m-12 3h8"/>'),
 palette:svg('<path d="M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.4-3.4 1.5 1.5 0 0 1 1.1-2.6H18a3 3 0 0 0 3-3 9 9 0 0 0-9-9Z"/><circle cx="7.5" cy="10" r=".7"/><circle cx="11" cy="6.5" r=".7"/><circle cx="16" cy="8" r=".7"/><circle cx="6.5" cy="14.5" r=".7"/>')
};
const flags={
 tr:'<svg class="flag" viewBox="0 0 30 20" aria-hidden="true"><rect width="30" height="20" fill="#e30a17"/><circle cx="12" cy="10" r="6" fill="#fff"/><circle cx="14" cy="10" r="4.8" fill="#e30a17"/><path d="m20 6.7 1 2.2 2.5.3-1.8 1.7.5 2.5-2.2-1.3-2.2 1.3.5-2.5-1.8-1.7 2.5-.3z" fill="#fff"/></svg>',
 de:'<svg class="flag" viewBox="0 0 30 20" aria-hidden="true"><path fill="#151515" d="M0 0h30v7H0z"/><path fill="#dd0000" d="M0 7h30v6H0z"/><path fill="#ffce00" d="M0 13h30v7H0z"/></svg>'
};
export const brandLogo='<svg class="brand-logo" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="sahin-gold" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#fff0ba"/><stop offset=".5" stop-color="#e3b85e"/><stop offset="1" stop-color="#ad7929"/></linearGradient></defs><rect x="1.5" y="1.5" width="61" height="61" rx="16" fill="#111820" stroke="#b9924c" stroke-width="1.5"/><path d="M8 15 32 24 55 12 47 28 36 34 48 33 40 42 32 52 25 39 12 30 26 32 18 25Z" fill="url(#sahin-gold)"/><path d="m35 29 10-5-4 7-6 3z" fill="#111820"/><path d="m17 47 5 4m23-3-4 4" stroke="#b9924c" stroke-width="2" stroke-linecap="round"/></svg>';
const short={obsidian:"Gold",nordic:"Nordic",german:"DE",emerald:"Emerald",midnight:"Midnight",graphite:"Graphite"};
export function controlsHtml(lang,design,theme,{q="",filter="all",screen="",barcode="",lot=""}={}){
 const de=lang==="de";
 const href=(l,d,t)=>{const params=new URLSearchParams(queryFor(l,d,t));if(screen)params.set("screen",screen);if(lot)params.set("lot",lot);if(barcode)params.set("barcode",barcode);if(q)params.set("q",q);if(filter!=="all")params.set("filter",filter);return "?"+esc(params.toString());};
 const fan=(kind,items,current,label,icon)=>{
  const entries=Object.entries(items);
  return '<details class="fan fan-'+kind+'" name="preview-fan"><summary class="fan-trigger" aria-label="'+esc(label)+'" title="'+esc(label)+'">'+icon+'</summary><div class="fan-options" role="group" aria-label="'+esc(label)+'">'+entries.map(([k,v],i)=>{
   const angle=Math.PI-i*(Math.PI/2)/(entries.length-1),radius=kind==="theme"?166:151;
   const x=Math.round(Math.cos(angle)*radius),y=Math.round(Math.sin(angle)*radius);
   const mark=kind==="design"?icons[k]:'<i class="theme-dot" style="--c1:'+v.colors[0]+';--c2:'+v.colors[2]+';--c3:'+v.colors[3]+'"></i>';
   const target=kind==="design"?href(lang,k,theme):href(lang,design,k);
   return '<a class="fan-item" style="--x:'+x+'px;--y:'+y+'px;--delay:'+(i*30)+'ms" href="'+target+'" title="'+esc(v.name+(kind==="design"?" · "+v[lang]:""))+'" aria-label="'+esc(v.name)+'" '+(k===current?'aria-current="true"':'')+'>'+mark+'<small>'+esc(kind==="design"?v.name:short[k])+'</small></a>';
  }).join("")+'</div></details>';
 };
 return '<div class="header-tools">'+clockHtml(lang)+'<div class="lang flag-lang" aria-label="'+(de?"Sprache":"Dil")+'">'+["tr","de"].map(l=>'<a href="'+href(l,design,theme)+'" aria-label="'+(l==="tr"?"Türkçe":"Deutsch")+'" title="'+(l==="tr"?"Türkçe":"Deutsch")+'" '+(lang===l?'aria-current="true"':'')+'>'+flags[l]+'</a>').join("")+'</div>'+fan("design",designs,design,(de?"Layout":"Tasarım")+' · '+designs[design].name,icons[design])+fan("theme",themes,theme,(de?"Farbschema":"Tema")+' · '+themes[theme].name,icons.palette)+'</div>';
}
// Shared development-only topbar; customer-facing builds must omit these controls.
export function clockHtml(lang){
 const now=new Date(),locale=lang==="de"?"de-DE":"tr-TR";
 return '<div class="preview-clock"><time data-preview-clock datetime="'+now.toISOString()+'"><b>'+new Intl.DateTimeFormat(locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"UTC"}).format(now)+'</b><small>'+new Intl.DateTimeFormat(locale,{day:"2-digit",month:"2-digit",year:"numeric",timeZone:"UTC"}).format(now)+' · UTC</small></time></div><script src="/preview-ui.js" defer></script>';
}
export const previewUiScript=`(()=>{const el=document.querySelector("[data-preview-clock]");if(el){const locale=document.documentElement.lang==="de"?"de-DE":"tr-TR";const h=new Intl.DateTimeFormat(locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"}),d=new Intl.DateTimeFormat(locale,{weekday:"short",day:"2-digit",month:"2-digit",year:"numeric"});function tick(){const now=new Date();el.dateTime=now.toISOString();el.querySelector("b").textContent=h.format(now);el.querySelector("small").textContent=d.format(now);}tick();setInterval(tick,1000);}try{const u=new URL(location.href),key="sahin.preview.ui:"+u.pathname;const allowedD=["executive","compact","focus","industrial","classic"],allowedT=["obsidian","nordic","german","emerald","midnight","graphite"];const saved=JSON.parse(sessionStorage.getItem(key)||"null");let changed=false;for(const [k,allowed] of [["design",allowedD],["theme",allowedT]]){if(!u.searchParams.has(k)&&allowed.includes(saved?.[k])){u.searchParams.set(k,saved[k]);changed=true;}}if(changed){location.replace(u.href);return;}sessionStorage.setItem(key,JSON.stringify({design:document.body.dataset.design,theme:document.body.dataset.theme}));}catch{}})();(()=>{const menu=document.querySelector(".warehouse .operation-menu");if(!menu)return;let pending=null;async function load(href,push){pending?.abort();const ctrl=new AbortController();pending=ctrl;try{const r=await fetch(href,{credentials:"same-origin",signal:ctrl.signal});if(!r.ok)throw Error("fetch");const doc=new DOMParser().parseFromString(await r.text(),"text/html");const panel=doc.querySelector("#warehouse-panel");if(!panel)throw Error("panel");if(ctrl.signal.aborted)return;document.querySelector("#warehouse-panel").replaceWith(panel);for(const a of menu.querySelectorAll("[data-operation]")){const selected=a.dataset.operation===doc.querySelector(".operation-menu [aria-current=true]")?.dataset.operation;if(selected)a.setAttribute("aria-current","true");else a.removeAttribute("aria-current");a.querySelector(".tile-check").textContent=selected?"✓":"";}const fresh=doc.querySelector(".header-tools");if(fresh){const old=document.querySelector(".header-tools");for(const a of old.querySelectorAll("a[href]")){const u=new URL(a.href);u.searchParams.set("screen",new URL(href).searchParams.get("screen")||"shelf");a.href=u.href;}}if(push)history.pushState(null,"",href);}catch(e){if(e.name!=="AbortError")location.assign(href);}}menu.addEventListener("click",e=>{const a=e.target.closest("[data-operation]");if(!a||e.button!==0||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();load(a.href,true);});addEventListener("popstate",()=>load(location.href,false));})();`;
export const controlStyles=`
.preview-clock{flex:none;text-align:right;padding-right:10px;border-right:1px solid var(--line);font-variant-numeric:tabular-nums}.preview-clock b{display:block;color:var(--text);font-size:22px;letter-spacing:-.7px;line-height:1.1}.preview-clock small{display:block;color:var(--muted);font-size:10px;white-space:nowrap;margin:3px 0 0}.header-tools .fan-item,.header-tools .flag-lang a{box-sizing:border-box}.header-tools .flag-lang{display:flex;border:1px solid var(--line);background:var(--surface)}.preview-topbar{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px;position:relative;z-index:50}.preview-topbar .brand{display:flex;align-items:center;gap:10px;letter-spacing:1.4px;font-weight:800;margin:0;color:var(--text)}.preview-topbar .brand small{color:var(--muted)}@media(max-width:420px){.preview-topbar{gap:8px}.preview-topbar .header-tools{margin-left:auto}.preview-clock{padding-right:6px}.preview-clock b{font-size:18px}.header-tools{gap:5px}}

.brand-logo{width:47px;height:47px;flex:none;filter:drop-shadow(0 3px 6px #0005)}
.brand{gap:10px;letter-spacing:1.3px}.brand small{font-size:9px;letter-spacing:1px}
.header-tools{display:flex;align-items:center;justify-content:flex-end;gap:9px;flex:none;position:relative;z-index:20}
.flag-lang{border-radius:30px;padding:3px;gap:3px;align-items:center}
.flag-lang a{display:flex;align-items:center;justify-content:center;width:34px;height:32px;padding:4px;border-radius:50%;border:1px solid transparent;background:transparent}
.flag-lang a[aria-current]{background:var(--subtle);border-color:var(--accent);box-shadow:0 0 0 1px var(--accent)}
.flag{width:24px;height:16px;border-radius:3px;display:block;box-shadow:0 1px 3px #0003}
.fan{position:relative;width:40px;height:40px;flex:none}
.fan-trigger{list-style:none;display:grid;place-items:center;width:40px;height:40px;border-radius:50%;background:var(--surface);color:var(--accent);border:1px solid var(--line);cursor:pointer;transition:transform .25s,background .25s;box-shadow:0 2px 8px #0002}
.fan-trigger::-webkit-details-marker{display:none}.fan-trigger::marker{content:""}
.fan[open]{z-index:30}.fan[open] .fan-trigger{transform:rotate(16deg);background:var(--button);color:var(--buttontext);border-color:var(--accent)}
.fan-options{position:absolute;top:20px;left:20px;width:0;height:0;z-index:40}
.fan-item{position:absolute;display:grid;place-items:center;align-content:center;gap:2px;width:50px;height:50px;left:-25px;top:-25px;border-radius:50%;background:var(--surface);color:var(--text);border:1px solid var(--line);text-decoration:none;box-shadow:0 6px 16px #0005;transform:translate(var(--x),var(--y));transition:background .2s,border-color .2s;animation:fan-expand .38s cubic-bezier(.2,.8,.3,1.15) both;animation-delay:var(--delay)}
.fan-item small{display:block;font-size:7.5px;line-height:1;letter-spacing:-.15px;color:var(--text);white-space:nowrap}
.fan-item svg{width:20px;height:20px;color:var(--accent)}
.fan-item[aria-current=true]{border:2px solid var(--accent);box-shadow:0 0 0 2px var(--surface),0 5px 14px #0005}
.fan-item:hover,.fan-item:focus-visible{background:var(--subtle);border-color:var(--accent)}
.theme-dot{width:24px;height:24px;border:1px solid var(--line);border-radius:50%;background:conic-gradient(var(--c1) 0 45%,var(--c2) 45% 73%,var(--c3) 73%)}
@keyframes fan-expand{from{transform:translate(0,0) scale(.3);opacity:0}to{transform:translate(var(--x),var(--y)) scale(1);opacity:1}}
@media(max-width:820px){header{gap:6px;flex-wrap:wrap;align-items:center}header>div:first-child{min-width:0;flex:1 1 185px}.header-tools{margin-left:auto}.brand-logo{width:41px;height:41px}}
@media(prefers-reduced-motion:reduce){.fan-item{animation:none}.fan-trigger{transition:none}}
`;
