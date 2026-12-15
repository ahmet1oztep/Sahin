// Preview only: presentation presets, independent of business rules.
export const designs={
 executive:{name:"Executive",tr:"Geniş kartlar ve yönetici özeti",de:"Große Karten und Managementübersicht"},
 compact:{name:"Compact",tr:"Yoğun tablo ve hızlı tarama",de:"Kompakte Tabellen"},
 focus:{name:"Focus",tr:"Öncelikli görevler",de:"Priorisierte Aufgaben"},
 industrial:{name:"Industrial",tr:"Operatives kontrol merkezi",de:"Operatives Kontrollzentrum"},
 classic:{name:"Classic",tr:"Klasik masaüstü düzeni",de:"Klassische Desktopstruktur"}
};
export const themes={
 obsidian:{name:"Obsidian Gold",colors:["#101318","#191e25","#e1bd73","#f0f2f5","#aab4c0","#343c47","#0b0e12","#e1bd73","#20180c","#242c35"]},
 nordic:{name:"Nordic White",colors:["#f0f4f8","#ffffff","#24548a","#16263b","#536477","#d4dfe9","#172e4a","#24548a","#ffffff","#e8eff7"]},
 german:{name:"German Signature",colors:["#14161b","#20242b","#f1c65d","#f7f7f8","#b5bbc5","#3e424a","#0c0e12","#c64149","#ffffff","#2b3039"]},
 emerald:{name:"Emerald",colors:["#f3f4ed","#ffffff","#27674e","#18382d","#52685b","#d6e1d6","#153c30","#27674e","#ffffff","#e7efe5"]},
 midnight:{name:"Midnight",colors:["#101b32","#192840","#a9c6ef","#f0f5ff","#b0c0da","#364863","#0c1426","#8bb4ea","#0c2039","#233650"]},
 graphite:{name:"Graphite",colors:["#e9edf0","#fbfcfd","#394e61","#25303a","#576571","#c9d1d8","#2c3741","#394e61","#ffffff","#e0e6eb"]}
};
export function selection(design,theme){return {design:Object.hasOwn(designs,design)?design:"executive",theme:Object.hasOwn(themes,theme)?theme:"obsidian"};}
export function queryFor(lang,design,theme){return new URLSearchParams({lang,...selection(design,theme)}).toString();}
export function themeCss(theme){const keys=["bg","surface","accent","text","muted","line","sidebar","button","buttontext","subtle"];return ":root{"+themes[selection(null,theme).theme].colors.map((v,i)=>"--"+keys[i]+":"+v).join(";")+"}";}
export function chooserHtml(lang,design,theme){
 const de=lang==="de";
 const opts=(items,current,desc)=>Object.entries(items).map(([k,v])=>'<option value="'+k+'" '+(k===current?"selected":"")+'>'+v.name+(desc?" · "+v[lang]:"")+'</option>').join("");
 return '<section class="chooser"><div><strong>'+(de?"Designstudio · Auswahl für Şahin":"Tasarım stüdyosu · Şahin için seçim")+'</strong><p>'+(de?"Layout und Farbschema unabhängig vergleichen · nur Vorschau":"Yerleşim ve renkleri bağımsız karşılaştır · yalnızca önizleme")+'</p><div class="swatches">'+themes[theme].colors.slice(0,5).map(c=>'<i style="background:'+c+'"></i>').join("")+'</div></div><form method="get"><input type="hidden" name="lang" value="'+lang+'"><label>'+(de?"Layout":"Tasarım")+'<select name="design">'+opts(designs,design,true)+'</select></label><label>'+(de?"Farbschema":"Tema")+'<select name="theme">'+opts(themes,theme,false)+'</select></label><button>'+(de?"Anzeigen":"Uygula")+'</button></form></section>';
}
export const styles=`
body{background:var(--bg);color:var(--text);font-size:14px}
aside{background:var(--sidebar);border-right:1px solid var(--line)}
.brand span{background:var(--accent);color:var(--sidebar)}
.brand small,footer{color:#b7c3ce}
nav a{color:#e3e9ef;transition:background .16s,transform .16s}
nav a:hover,nav a:focus-visible{background:#ffffff1c;transform:translateX(2px)}
main{max-width:1700px}h1,h2,h3{color:var(--text)}p,small,th,td:before{color:var(--muted)}
a,.offer strong{color:var(--accent)}
.lang,.panel,.stat,.offer,.chooser{background:var(--surface);border:1px solid var(--line)}
.lang a{color:var(--text)}.lang a[aria-current]{background:var(--button);color:var(--buttontext)}
.hero{background:linear-gradient(125deg,var(--sidebar),color-mix(in srgb,var(--sidebar),var(--accent) 22%));border:1px solid var(--line);box-shadow:0 12px 30px #0002}
.hero h2{color:#fff}.hero small,.hero p{color:#d5dfe8}
.button,button{background:var(--button);color:var(--buttontext);transition:filter .15s,transform .15s;box-shadow:0 2px 5px #0002}
button:hover,.button:hover{filter:brightness(1.1);transform:translateY(-1px)}
.light{background:var(--accent);color:var(--sidebar)}
.filters input,.filters select,.chooser select{background:var(--subtle);color:var(--text);border:1px solid var(--line)}
th,td{border-color:var(--line)}.offer del{color:var(--muted)}
.stat,.panel,.offer{box-shadow:0 4px 16px #0000000c}
.stat b.soon,.stat b.review{color:#a76a22}.stat b.blocked{color:#d05252}
body:is([data-theme=obsidian],[data-theme=german],[data-theme=midnight]) .stat b:is(.soon,.review){color:#f1bd65}
.disclaimer,.notice{background:var(--subtle);color:var(--text)}.notice.blocked{background:#fae4e0;color:#8a2424}
.chooser{padding:15px 18px;border-radius:12px;margin:0 0 22px;display:grid;grid-template-columns:1fr auto;gap:12px;align-items:center}
.chooser strong{display:block;font-size:14px}.chooser p{font-size:12px;margin:4px 0 0}
.chooser form{display:flex;gap:8px;align-items:end;flex-wrap:wrap}
.chooser label{display:grid;gap:4px;font-size:11px;color:var(--muted)}
.chooser select{padding:10px;border-radius:7px;max-width:100%;font:inherit}
.swatches{display:flex;gap:4px;margin-top:9px}.swatches i{width:15px;height:15px;border:1px solid var(--line);border-radius:50%}
.workspace{display:grid;gap:16px;grid-template-columns:minmax(0,1fr)}.workspace>.panel,.workspace>.hero,.workspace>.bottom{margin:0}
.priority-list{display:grid;gap:9px}.priority-list a{display:flex;justify-content:space-between;align-items:center;padding:13px;background:var(--subtle);border:1px solid var(--line);border-radius:8px;text-decoration:none;gap:10px;color:var(--text)}.priority-list a b{color:var(--accent);font-size:19px}
body[data-design=executive] .workspace{grid-template-columns:minmax(0,2.25fr) minmax(245px,1fr)}
body[data-design=executive] :is(.hero,.stats,.bottom,#checkout){grid-column:1/-1}
body[data-design=executive] #inventory{grid-column:1;grid-row:3/5}
body[data-design=executive] #priorities{grid-column:2;grid-row:3}
body[data-design=executive] #offers{grid-column:2;grid-row:4}
body[data-design=executive] .offers{grid-template-columns:1fr}
body[data-design=executive] .stat{padding:23px;border-radius:17px}
body[data-design=compact] aside{width:188px;padding:18px 10px}
body[data-design=compact] main{margin-left:188px;padding:20px}
body[data-design=compact] .workspace{gap:8px}
body[data-design=compact] .hero{padding:12px 18px;border-radius:7px}
body[data-design=compact] .hero h2{font-size:21px}
body[data-design=compact] .hero p{display:none}
body[data-design=compact] :is(.stat,.panel,.offer){padding:11px;border-radius:6px}
body[data-design=compact] :is(th,td){padding:7px 8px;font-size:12px}
body[data-design=compact] .stats{gap:7px}
body[data-design=compact] .stat b{font-size:23px}
body[data-design=compact] #inventory{order:-1}
body[data-design=compact] .priority-list{grid-template-columns:repeat(3,minmax(0,1fr))}
body[data-design=focus] aside{position:static;width:auto;flex-direction:row;align-items:center;gap:22px;padding:14px 28px}
body[data-design=focus] aside .brand{margin:0}
body[data-design=focus] nav{display:flex;flex-wrap:wrap;gap:3px}
body[data-design=focus] aside footer{display:none}
body[data-design=focus] main{margin:0 auto;max-width:1120px}
body[data-design=focus] .hero{order:-3}
body[data-design=focus] #priorities{order:-2;padding:25px}
body[data-design=focus] .priority-list{grid-template-columns:repeat(3,minmax(0,1fr))}
body[data-design=focus] .priority-list a{flex-direction:column;align-items:flex-start;min-height:105px;padding:18px}
body[data-design=focus] .priority-list a b{font-size:33px}
body[data-design=focus] .stats{order:-1}
body[data-design=focus] .stat{padding:12px}
body[data-design=focus] .stat b{font-size:22px}
body[data-design=industrial] aside{width:190px;padding:20px 10px;border-right:3px solid var(--accent)}
body[data-design=industrial] main{margin-left:190px;padding:22px}
body[data-design=industrial] .workspace{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
body[data-design=industrial] :is(.hero,.stats,#inventory,.bottom,#offers){grid-column:1/-1}
body[data-design=industrial] #priorities{grid-column:1;grid-row:3}
body[data-design=industrial] #checkout{grid-column:2;grid-row:3}
body[data-design=industrial] :is(.panel,.stat,.hero,.offer,button,.button){border-radius:3px}
body[data-design=industrial] .panel{border-top:3px solid var(--accent)}
body[data-design=industrial] .stat b{font-variant-numeric:tabular-nums;font-family:ui-monospace,monospace}
body[data-design=classic] aside{position:static;width:100%;padding:12px 22px;display:block;border:0}
body[data-design=classic] .brand{margin:0 0 12px}
body[data-design=classic] nav{display:flex;flex-wrap:wrap;gap:1px;border-top:1px solid #ffffff25;padding-top:6px}
body[data-design=classic] nav a{border-radius:0;padding:9px 15px}
body[data-design=classic] aside footer{display:none}
body[data-design=classic] main{margin:0 auto;padding:18px;max-width:1450px}
body[data-design=classic] .workspace{display:flex;flex-direction:column;gap:9px}
body[data-design=classic] .hero{padding:12px 18px;border-radius:0}
body[data-design=classic] .hero h2{font-size:20px}
body[data-design=classic] .hero p{display:none}
body[data-design=classic] :is(.stat,.panel,.offer){border-radius:2px;box-shadow:none}
body[data-design=classic] .stat{padding:9px 14px;display:flex;align-items:center;gap:12px}
body[data-design=classic] .stat b{font-size:20px;margin:0}
body[data-design=classic] .panel h2{padding:8px 12px;background:var(--subtle);border-bottom:1px solid var(--line);font-size:16px}
body[data-design=classic] #priorities{order:5}
body[data-design=classic] th{background:var(--subtle)}
:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
@media(max-width:1120px){body[data-design=executive] .workspace{grid-template-columns:1fr}body[data-design=executive] .workspace>*{grid-column:1!important;grid-row:auto!important}body[data-design=executive] .offers{grid-template-columns:repeat(auto-fit,minmax(140px,1fr))}.chooser{grid-template-columns:1fr}}
@media(max-width:820px){body[data-design] aside{position:static;width:auto;display:block;padding:13px}body[data-design] main{margin:0;padding:14px}body[data-design] nav{display:flex;flex-wrap:nowrap;overflow:auto}body[data-design] nav a{white-space:nowrap}body[data-design] .workspace{display:grid;grid-template-columns:minmax(0,1fr)}body[data-design] .workspace>*{grid-column:1!important;grid-row:auto!important}body[data-design] .priority-list{grid-template-columns:1fr}body[data-design=focus] .priority-list a{min-height:0;flex-direction:row;align-items:center}body[data-design=classic] .stat{display:block}body:is([data-design=compact],[data-design=classic]) table{display:table;min-width:530px}body:is([data-design=compact],[data-design=classic]) thead{display:table-header-group;position:static;width:auto;height:auto;clip:auto}body:is([data-design=compact],[data-design=classic]) tbody{display:table-row-group}body:is([data-design=compact],[data-design=classic]) tr{display:table-row;border:0}body:is([data-design=compact],[data-design=classic]) td{display:table-cell;text-align:left;border-bottom:1px solid var(--line);white-space:nowrap}body:is([data-design=compact],[data-design=classic]) td:before{display:none}body:is([data-design=compact],[data-design=classic]) .table{overflow:auto}tr{border-color:var(--line)}.chooser form{display:grid;grid-template-columns:1fr 1fr}.chooser form button{grid-column:1/-1}.chooser label{min-width:0}}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}
`;
