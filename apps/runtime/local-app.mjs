import { retryPosReview } from "../../packages/storage/pos-review-service.mjs";
// Real local browser workspaces. No synthetic data or browser-supplied identity.
import { randomUUID } from "node:crypto";
import { equalSecret,body } from "./http.mjs";
import { actorFromDb,businessDay,readSnapshot } from "../../packages/storage/db-helpers.mjs";
import { can,requirePermission } from "../../packages/domain/permissions.mjs";
import { readStockModel } from "../../packages/storage/stock-read-model.mjs";
import { campaignFromRow } from "../../packages/storage/campaign-stock.mjs";
import { verifyBatch } from "../../packages/storage/pos-integrity.mjs";
import { dailyTasks } from "../../packages/storage/task-service.mjs";
import { recordCount,decideCount,countReviewQueue } from "../../packages/storage/count-service.mjs";
import { warehouseOperation,warehouseStock } from "../../packages/storage/warehouse-service.mjs";
import { holdOperation } from "../../packages/storage/hold-service.mjs";
import { prepareExpiryCampaign,approveExpiryCampaign,confirmExpiryPrice,cancelExpiryCampaign } from "../../packages/storage/expiry-campaign-service.mjs";
import { previewReceiptImport,importReceiptCsv } from "../../packages/storage/receipt-import-service.mjs";
import { postReceiptLine,approveReceiptLine } from "../../packages/storage/receipt-service.mjs";
import { closeReceipt,rejectReceiptLine } from "../../packages/storage/receipt-drafts.mjs";
import { latestObservation } from "../../packages/storage/receipt-observations.mjs";
import { addMasterData,columns } from "./setup.mjs";
import { selection,themeCss,queryFor } from "../preview/designs.mjs";
import { brandLogo,controlsHtml,controlStyles } from "../preview/preview-controls.mjs";
export const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const headers={"Content-Type":"text/html; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'","X-Robots-Tag":"noindex, nofollow"};
export function htmlReply(res,status,html,extra={}){res.writeHead(status,{...headers,...extra});res.end(html);}
const money=(c,lang)=>new Intl.NumberFormat(lang==="de"?"de-DE":"tr-TR",{style:"currency",currency:"EUR"}).format(c/100);
const css=`
*{box-sizing:border-box}body{margin:0;background:#101820;color:#edf3f8;font:15px system-ui,sans-serif}body[data-role=warehouse]{background:radial-gradient(ellipse at 10% 0,#25453b,#101820 65%)}body[data-role=cashier]{background:#13243b}header{position:sticky;top:0;z-index:2;display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;background:#19262f;border-bottom:1px solid #43515b;padding:12px 20px}.brand{display:flex;align-items:center;gap:10px;font-size:20px;letter-spacing:2px;font-weight:800}.brand-logo{width:44px;height:44px}.meta{display:flex;gap:10px;align-items:center;flex-wrap:wrap;font-size:12px}.meta a{padding:9px;border:1px solid #65736d;border-radius:7px;color:#fff;text-decoration:none}main{max-width:1260px;margin:auto;padding:20px}h1{font-size:26px;margin:0 0 14px}h2{font-size:20px;margin:0 0 12px}h3{font-size:16px}small,.muted{color:#b2c4cf}p{line-height:1.5}.panel,.tile{background:#21303bda;border:1px solid #43515b;border-radius:14px;padding:16px;box-shadow:0 8px 24px #0003}.panel{margin:14px 0}.tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}.tile{display:grid;align-content:center;justify-items:center;min-height:110px;color:#edf3f8;text-decoration:none;font-size:18px;font-weight:700;text-align:center}.tile[aria-current=true]{border:2px solid #e1bd73;box-shadow:0 0 0 2px #e1bd7344,0 8px 24px #0004}.table-wrap{overflow:auto}table{width:100%;border-collapse:collapse}td,th{padding:11px 8px;text-align:left;border-bottom:1px solid #43515b;vertical-align:top}th{color:#b2c4cf;font-size:12px}details{margin:5px 0}summary{cursor:pointer;color:#e1bd73;padding:8px 0}form{display:flex;flex-wrap:wrap;gap:9px;align-items:end;margin:10px 0}label{display:grid;gap:5px;font-size:12px;min-width:0}textarea{background:#101820;color:#edf3f8;border:1px solid #65736d;border-radius:8px;padding:9px;width:min(100%,460px);font:14px monospace;resize:vertical}.receipt{border-top:1px solid #43515b;padding:10px 0}input,select,button{font:inherit;min-height:44px;border-radius:8px;padding:9px;color:#edf3f8;background:#101820;border:1px solid #65736d;max-width:100%}button{background:#e1bd73;color:#211a10;font-weight:750;border:0;cursor:pointer}input[type=checkbox]{min-height:20px;width:20px}input[type=number]{width:100px}input[type=search]{width:min(100%,320px)}a{color:#e1bd73}.notice{padding:12px;border:1px solid #e1bd73;border-radius:8px}.bad{border-color:#ef8d88}.list{list-style:none;margin:0;padding:0}.list li{padding:12px 0;border-bottom:1px solid #43515b}.stats{display:flex;gap:12px;flex-wrap:wrap;margin:12px 0}.stats div{padding:12px 18px;border:1px solid #43515b;border-radius:9px;flex:1}.stats b{display:block;font-size:25px;color:#e1bd73}a:focus-visible,input:focus-visible,button:focus-visible,select:focus-visible,summary:focus-visible{outline:3px solid #e1bd73;outline-offset:2px}@media(max-width:700px){main{padding:12px}.tiles{grid-template-columns:repeat(2,minmax(0,1fr))}.tile{min-height:95px;font-size:16px}td,th{font-size:13px}.panel{padding:12px}header{padding:10px}}`;
const productionStyles=`
body,body[data-role=cashier]{background:var(--bg);color:var(--text)}body[data-role=warehouse]{background:radial-gradient(ellipse at 10% 0,color-mix(in srgb,var(--accent) 18%,var(--bg)),var(--bg) 65%)}header{background:var(--surface);border-color:var(--line);z-index:50}.panel,.tile,.stats div{background:var(--surface);border-color:var(--line);color:var(--text)}.tile{position:relative;gap:10px;min-height:90px}.tile svg{width:28px;height:28px;color:var(--accent)}.tile[aria-current=true]{border:2px solid var(--accent);background:color-mix(in srgb,var(--accent) 14%,var(--surface));box-shadow:0 0 0 2px color-mix(in srgb,var(--accent) 22%,transparent),0 8px 24px #0003}.tile[aria-current=true]:after{content:"✓";position:absolute;right:10px;top:6px;color:var(--accent)}.tile:hover{border-color:var(--accent)}.meta>span,small,.muted,th{color:var(--muted)}.meta>a,td,th,.receipt,.list li{border-color:var(--line)}.meta>a{color:var(--text)}input,textarea,select{background:var(--bg);color:var(--text);border-color:var(--line)}button{background:var(--button);color:var(--buttontext)}summary,a,.stats b{color:var(--accent)}.notice{background:var(--subtle);border-color:var(--accent)}.notice.bad{border-color:#ef8d88}a:focus-visible,input:focus-visible,button:focus-visible,select:focus-visible,summary:focus-visible{outline-color:var(--accent)}.meta .fan{margin:0}.meta .fan-trigger{padding:0}body[data-role=manager] .tiles{grid-template-columns:repeat(auto-fit,minmax(145px,1fr))}body[data-role=warehouse] .tile,body[data-role=warehouse] .panel{background:color-mix(in srgb,var(--surface) 78%,transparent);backdrop-filter:blur(14px);box-shadow:0 8px 24px #0003,inset 0 1px 0 #ffffff20}body[data-role=warehouse] .tile{min-height:122px}body[data-role=cashier] input[type=search]{font-size:20px;min-height:56px}body[data-design=compact] .tile{min-height:62px;font-size:14px;gap:4px}body[data-design=compact] .tile svg{width:20px;height:20px}body[data-design=compact] td,body[data-design=compact] th{padding:7px;font-size:13px}body[data-design=focus] main{max-width:980px}body[data-design=focus] .tile{min-height:132px}body[data-design=industrial] :is(.tile,.panel){border-radius:3px;border-top:3px solid var(--accent)}body[data-design=classic] :is(.tile,.panel){border-radius:2px;box-shadow:none}body[data-design=classic] .tile{min-height:48px;display:flex;justify-content:center;align-items:center;gap:8px;font-size:14px}body[data-design=classic] .tile svg{width:18px;height:18px}@media(max-width:700px){body[data-role=manager] .tiles{grid-template-columns:repeat(2,minmax(0,1fr))}body[data-role=warehouse] .tile{min-height:105px}.meta{width:100%;justify-content:space-between}.tile{font-size:15px}.tile svg{width:24px;height:24px}}@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`;
const tilePaths={stock:'<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 10h16M10 4v16"/>',campaigns:'<path d="M3 3h8l10 10-8 8L3 11z"/><circle cx="7" cy="7" r="1"/>',counts:'<path d="M4 12l5 5L20 6"/>',receipts:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h6"/>',tasks:'<path d="M4 6h16M4 12h16M4 18h16M2 6h1M2 12h1M2 18h1"/>',count:'<path d="M4 4h16v16H4zM4 9h16M9 4v16M15 4v16"/>',move:'<path d="M3 7h17l-4-4m4 4-4 4M21 17H4l4-4m-4 4 4 4"/>',hold:'<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4"/>',disposition:'<path d="M3 9h18M6 9l1 12h10l1-12M8 5h8M10 13v5m4-5v5"/>',master:'<circle cx="12" cy="12" r="4"/><path d="M12 2v4m0 12v4M2 12h4m12 0h4"/>',posStatus:'<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4"/>'};
const tileIcon=id=>'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+(tilePaths[id]??tilePaths.stock)+'</svg>';
export function shell({lang="tr",role="manager",store="",title,content,at,controls=null}){
 const de=lang==="de";const date=new Intl.DateTimeFormat(de?"de-DE":"tr-TR",{dateStyle:"short",timeStyle:"short",timeZone:"UTC"}).format(new Date(at));
 return '<!doctype html><html lang="'+lang+'"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Şahin | '+esc(title)+'</title><style>'+themeCss(controls?.theme??"obsidian")+css+productionStyles+(controls?controlStyles:"")+'</style><body data-role="'+esc(role)+'"'+(controls?' data-design="'+esc(controls.design)+'" data-theme="'+esc(controls.theme)+'"':"")+'><header><div class="brand">'+brandLogo+'SAHIN</div><div class="meta"><span>'+esc(store)+'</span>'+(controls?controlsHtml(lang,controls.design,controls.theme,{screen:controls.screen,q:controls.q}):'<time datetime="'+esc(at)+'">'+esc(date)+' UTC</time><a href="?lang=tr">TR</a><a href="?lang=de">DE</a>')+'</div></header><main><h1>'+esc(title)+'</h1>'+content+'</main></body></html>';
}
function requestOrigin(req,config){
 const tls=!!req.socket.encrypted,host=config.host??"127.0.0.1",port=req.socket.localPort;
 // Exact configured origin or loopback host, not an untrusted forwarded header.
 const protocol=tls?"https:":"http:";
 if(config.uiOrigin){const u=new URL(config.uiOrigin);if(u.protocol!==protocol||u.origin!==config.uiOrigin||req.headers.host!==u.host)return null;return u.origin;}
 const authority=(host==="::1"?"[::1]":host)+":"+port;
 if(req.headers.host!==authority)return null;
 return protocol+"//"+authority;
}
function staffCredential(req,config){
 const h=req.headers.authorization??"";
 if(!h.startsWith("Basic ")||h.length>8192)return null;
 let value;try{value=Buffer.from(h.slice(6),"base64").toString("utf8");}catch{return null;}
 const i=value.indexOf(":");if(i<1)return null;
 return (config.credentials??[]).find(c=>c.kind==="staff"&&c.actorId===value.slice(0,i)&&equalSecret(value.slice(i+1),c.token))??null;
}
const field=(k,v)=>'<input type="hidden" name="'+k+'" value="'+esc(v)+'">';
const select=(k,opts)=>'<select name="'+k+'">'+opts.map(([v,n])=>'<option value="'+esc(v)+'">'+esc(n)+'</option>').join("")+'</select>';
const input=(k,type="text",attrs="")=>'<input name="'+k+'" type="'+type+'" '+attrs+'>';
function renderApp(db,{actor,storeId,at,lang,screen,q,result,error,design,theme,recoveryPending}){
 const de=lang==="de",t=(a,b)=>de?b:a,name=r=>de?r.nameDe:r.nameTr;
 const permission=p=>can(actor,p,storeId),manager=permission("analytics.read"),warehouse=permission("stock.count");
 ({design,theme}=selection(design??(manager?"executive":warehouse?"focus":"compact"),theme??(manager?"obsidian":warehouse?"emerald":"midnight")));
 const store=db.prepare("SELECT name,timezone FROM stores WHERE id=?").get(storeId);if(!store)throw Error("STORE_NOT_FOUND");
 const model=readSnapshot(db,()=>readStockModel(db,{storeId,asOf:businessDay(at,store.timezone),at}));
 const screens=["stock",...(permission("campaign.propose")?["campaigns"]:[]),...(permission("stock.adjust")?["counts"]:[]),...(permission("stock.count")?["count"]:[]),...(permission("stock.move")?["move"]:[]),...(permission("stock.hold")?["hold"]:[]),...(permission("stock.release")?["disposition"]:[]),...(permission("stock.receive")?["receipts"]:[]),...(permission("task.read")?["tasks"]:[]),...(permission("settings.manage")?["master"]:[]),...(permission("analytics.read")||permission("sale.record")?["posStatus"]:[])];
 screen=screens.includes(screen)?screen:screens[0];
 const labels={stock:t("Stok","Bestand"),campaigns:t("Kampanyalar","Aktionen"),counts:t("Sayım onayı","Zählfreigabe"),receipts:t("İrsaliyeler","Lieferscheine"),tasks:t("Görevler","Aufgaben"),count:t("Sayım","Zählung"),move:t("Raf hareketi","Umlagerung"),hold:t("Ayır / bloke et","Sperren"),master:t("Tanımlar","Stammdaten"),disposition:t("Fire / iade","Verlust / Rückgabe"),posStatus:t("Kasa bağlantısı","Kassenanbindung")};
 const url=id=>"/app?"+esc(queryFor(lang,design,theme)+"&screen="+id);
 const form=(action,hidden,fields,label)=>'<form method="post" action="'+url(screen)+'">'+field("action",action)+Object.entries(hidden).map(([k,v])=>field(k,v)).join("")+fields+'<button>'+label+'</button></form>';
 const search='<form method="get" action="/app">'+field("lang",lang)+field("screen",screen)+field("design",design)+field("theme",theme)+'<input type="search" name="q" value="'+esc(q)+'" maxlength="100" placeholder="'+t("Ürün, barkod, parti","Artikel, Barcode, Charge")+'"><button>'+t("Ara","Suchen")+'</button></form>';
 const rows=model.rows.filter(r=>!q||[r.nameDe,r.nameTr,r.gtin,r.internalCode,r.batchCode].some(v=>String(v??"").toLowerCase().includes(q.toLowerCase())));
 const table=(heads,rs)=>'<div class="table-wrap"><table><thead><tr>'+heads.map(x=>'<th>'+x+'</th>').join("")+'</tr></thead><tbody>'+rs.join("")+'</tbody></table></div>';
 const empty=t("Kayıt bulunamadı.","Keine Einträge vorhanden.");
 let content="";
 if(["stock","count","move","hold"].includes(screen)){
  const locs=warehouse||manager?db.prepare("SELECT code,kind FROM store_locations WHERE store_id=? AND active=1 ORDER BY code").all(storeId):[];
  const operations=r=>{
   if(!["count","move","hold"].includes(screen)){
    let controls=manager&&permission("campaign.propose")&&r.offerEligible?form("campaign.prepare",{lotId:r.lotId},"",t("Öneri oluştur","Vorschlag erstellen")):"";
    if(permission("stock.adjust")&&!r.batchVerified)controls+=form("batch.verify",{id:randomUUID(),lotId:r.lotId,expectedVersion:r.version},'<label>'+t("Fiziksel adet","Ist-Menge")+input("physical","number",'min="0" required')+'</label><label>'+t("Parti kodu","Charge")+input("batchCode","text",'required')+'</label><label>'+t("Tarih","Datum")+input("expiryDate","date")+'</label>',t("Partiyi doğrula","Charge bestätigen"));
    return controls;
   }
   const details=warehouseStock(db,{actorId:actor.id,lotId:r.lotId});
   const sources=[["",t("Yerleştirilmemiş","Nicht eingelagert")+" ("+details.unallocated+")"],...details.locations.map(x=>[x.location_code,x.location_code+" ("+x.qty+")"])];
   const common={id:randomUUID(),lotId:r.lotId,expectedVersion:r.version};
   if(screen==="count")return form("count.record",common,'<label>'+t("Sayım alanı","Zählbereich")+select("scope", [["unallocated",t("Yerleştirilmemiş","Nicht eingelagert")],["held",t("Bloke","Gesperrt")],...details.locations.map(x=>["loc:"+x.location_code,x.location_code])])+'</label><label>'+t("Fiziksel adet","Ist-Menge")+input("physical","number",'min="0" step="1" required')+'</label>',t("Sayımı kaydet","Zählung speichern"));
   const qty='<label>'+t("Adet","Menge")+input("quantity","number",'min="1" step="1" required')+'</label>';
   const from='<label>'+t("Kaynak","Quelle")+select("fromLocation",sources)+'</label>';
   if(screen==="move")return form("warehouse.move",common,from+'<label>'+t("Hedef","Ziel")+select("toLocation",[["",t("Yerleştirilmemiş","Nicht eingelagert")],...locs.map(x=>[x.code,x.code])])+'</label>'+qty+'<label>'+t("Neden","Grund")+select("reasonCode",[["putaway",t("Yerleştirme","Einlagern")],["replenishment",t("Raf tamamlama","Auffüllen")],["relocation",t("Yer değiştirme","Umlagern")]])+'</label>',t("Hareketi kaydet","Bewegung speichern"));
   return form("warehouse.hold",common,from+qty+'<label>'+t("Neden","Grund")+select("reasonCode",[["damage",t("Hasar","Schaden")],["quality",t("Kalite","Qualität")],["recall",t("Geri çağırma","Rückruf")],["date_check",t("Tarih kontrolü","Datumsprüfung")]])+'</label>',t("Bloke et","Sperren"));
  };
  content=search+table([t("Ürün / parti","Artikel / Charge"),t("Tarih","Datum"),t("Fiziksel / kullanılabilir","Physisch / verfügbar"),t("Fiyat","Preis"),t("İşlem","Aktion")],rows.map(r=>'<tr><td><b>'+esc(name(r))+'</b><br><small>'+esc(r.batchCode)+' · '+esc(r.gtin??r.internalCode)+'</small></td><td>'+esc(r.dateKind)+' '+esc(r.expiryDate)+'</td><td>'+r.physical+' / '+r.available+'<br><small>'+t("Bloke","Gesperrt")+': '+r.held+'</small></td><td>'+money(r.priceCents,lang)+'</td><td>'+operations(r)+'</td></tr>'));
  if(!rows.length)content+='<p>'+empty+'</p>';
 }else if(screen==="disposition"&&permission("stock.release")){
  const holds=db.prepare("SELECT h.*,l.version,l.lot_code,p.name_tr,p.name_de,h.qty-COALESCE((SELECT SUM(r.qty) FROM stock_hold_releases r WHERE r.hold_id=h.id),0) remaining FROM stock_holds h JOIN lots l ON l.id=h.lot_id JOIN products p ON p.id=l.product_id WHERE l.store_id=? ORDER BY h.opened_at").all(storeId).filter(h=>h.remaining>0);
  content='<p class="muted">'+t("Önce ürünü ayırın. Sonra fiziksel kontrol, fire veya tedarikçiye iade kararını kaydedin.","Ware zuerst sperren. Dann Prüfung, Entsorgung oder Lieferantenretoure buchen.")+'</p>'+table([t("Ürün / parti","Artikel / Charge"),t("Bloke adet / neden","Gesperrt / Grund"),t("Yetkili karar","Entscheidung")],holds.map(h=>{
   const ids=()=>({id:randomUUID(),lotId:h.lot_id,holdId:h.id,expectedVersion:h.version});
   const qty='<label>'+t("Adet","Menge")+input("quantity","number",'min="1" max="'+h.remaining+'" required')+'</label>';
   const yes='<label>'+t("Fiziksel işlemi doğruladım","Physische Aktion bestätigt")+input("confirmed","checkbox",'value="yes" required')+'</label>';
   const receipts=db.prepare("SELECT l.id,r.external_ref,s.name FROM receipt_lines l JOIN receipts r ON r.id=l.receipt_id JOIN suppliers s ON s.id=r.supplier_id WHERE l.lot_id=? AND l.status='accepted' ORDER BY r.external_ref").all(h.lot_id);
   let forms=form("hold.release",ids(),qty+yes,t("Güvenli: blokeyi kaldır","Freigeben"));
   if(permission("stock.dispose"))forms+=form("hold.dispose",ids(),qty+'<label>'+t("Neden","Grund")+select("reasonCode",[["damage",t("Hasar","Schaden")],["expiry",t("Tarih","Datum")],["other",t("Diğer","Sonstiges")]])+'</label>'+yes,t("Fire kaydet","Entsorgung buchen"));
   if(permission("stock.supplier_return")&&receipts.length)forms+=form("hold.return",ids(),qty+'<label>'+t("Kaynak irsaliye","Ursprungsbeleg")+select("receiptLineId",receipts.map(r=>[r.id,r.external_ref+" · "+r.name]))+'</label><label>'+t("Neden","Grund")+select("reasonCode",[["damage",t("Hasar","Schaden")],["quality",t("Kalite","Qualität")],["wrong_product",t("Yanlış ürün","Falscher Artikel")],["commercial",t("Ticari","Kaufmännisch")]])+'</label>'+yes,t("Tedarikçiye iade","Lieferantenretoure"));
   return '<tr><td>'+esc(de?h.name_de:h.name_tr)+'<br>'+esc(h.lot_code)+'</td><td>'+h.remaining+' · '+esc(h.reason_code)+'</td><td>'+forms+'</td></tr>';
  }));if(!holds.length)content+='<p>'+empty+'</p>';
 }else if(screen==="posStatus"){
  const source=db.prepare("SELECT source_id FROM pos_sources WHERE store_id=? AND active=1").get(storeId);
  content='<div class="stats"><div><small>'+t("Kaynak","Quelle")+'</small><b>'+esc(source?.source_id??"—")+'</b></div><div><small>'+t("Veri akışı","Datenfluss")+'</small><b>'+ (model.feed.ready?t("Güncel","Aktuell"):t("Hazır değil","Nicht bereit"))+'</b><small>'+esc(model.feed.reason??"")+'</small></div><div><small>'+t("İnceleme","Prüfung")+'</small><b>'+model.pendingPosReviews+'</b></div></div><p>'+t("Bu durum gerçek kesinleşmiş kasa belgeleri ve kaynak kontrol noktalarından hesaplanır. Ödeme veya mali fiş işlemi bu ekranda yapılmaz.","Dieser Status beruht auf finalisierten Kassenbelegen und Quellen-Checkpoints. Keine Zahlung oder Fiskalbelege auf dieser Seite.")+'</p>';
  if(permission("sale.reconcile")){const pending=db.prepare("SELECT e.id,e.external_id,e.kind,e.occurred_at,r.reason_code,r.revision FROM pos_events e JOIN pos_current_results r ON r.event_id=e.id WHERE e.store_id=? AND r.status='review' ORDER BY e.occurred_at LIMIT 100").all(storeId);content+=table([t("Belge","Beleg"),t("Tür","Art"),t("Tarih","Datum"),t("Neden","Grund")],pending.map(x=>'<tr><td>'+esc(x.external_id)+'</td><td>'+esc(x.kind)+'</td><td>'+esc(x.occurred_at)+'</td><td>'+esc(x.reason_code)+form("pos.retry",{id:randomUUID(),eventId:x.id,expectedRevision:x.revision},'<label>'+t("Fiziksel stok ve belgeyi kontrol ettim","Bestand und Beleg geprüft")+input("confirmed","checkbox",'value="yes" required')+'</label>',t("Belgeyi yeniden işle","Beleg erneut verarbeiten"))+'</td></tr>'));}
 }else if(screen==="campaigns"&&manager){
  const campaigns=db.prepare("SELECT * FROM campaigns WHERE store_id=? ORDER BY proposed_on DESC").all(storeId).map(campaignFromRow);
  content=table([t("Ürün / parti","Artikel / Charge"),t("Fiyat","Preis"),t("Durum","Status"),t("İşlem","Aktion")],campaigns.map(c=>{const r=model.rows.find(r=>r.lotId===c.lotId);let actions="";
   if(c.status==="pending"&&permission("campaign.approve"))actions+=form("campaign.approve",{campaignId:c.id},'<label>'+t("Maliyet altı fiyatı açıkça kabul ediyorum","Unter Einstandspreis ausdrücklich bestätigen")+input("acknowledgeBelowCost","checkbox",'value="yes"')+'</label>',t("Onayla","Freigeben"));
   if(c.status==="approved"&&permission("campaign.publish"))actions+=form("campaign.confirm",{campaignId:c.id},'<label>'+t("Kasada doğrulanan fiyat (sent)","Bestätigter Kassenpreis (Cent)")+input("confirmedPriceCents","number",'min="0" step="1" required')+'</label><label>'+t("Fiziksel parti kodu","Tatsächliche Charge")+input("confirmedBatchCode","text",'required maxlength="80"')+'</label><label>'+t("Fiyat mağazada uygulanıyor","Preis im Markt aktiv")+input("priceAvailableInStore","checkbox",'value="yes" required')+'</label>',t("Fiyatı teyit et","Preis bestätigen"));
   if(["pending","approved","published"].includes(c.status)&&permission("campaign.cancel"))actions+=form("campaign.cancel",{campaignId:c.id},"",t("İptal et","Stornieren"));
   return '<tr><td>'+esc(r?name(r):c.lotId)+'<br><small>'+esc(r?.batchCode)+'</small></td><td>'+money(c.basePriceCents,lang)+' → '+money(c.discountedPriceCents,lang)+'</td><td>'+esc(c.status)+'</td><td>'+actions+'</td></tr>';}));if(!campaigns.length)content+='<p>'+empty+'</p>';
 }else if(screen==="counts"&&manager&&permission("stock.adjust")){
  const counts=countReviewQueue(db,{actorId:actor.id,storeId});
  content=table([t("Parti","Charge"),t("Kayıt / sayım","Soll / Ist"),t("İşlem","Aktion")],counts.map(c=>'<tr><td>'+esc(c.lot_id)+'<br>'+esc(c.location_code??c.scope_kind)+'</td><td>'+c.recorded_qty+' / '+c.physical_qty+'</td><td>'+(c.stale?'<p>'+t("Yeniden sayım gerekli","Neu zählen")+'</p>':form("count.decide",{countId:c.id,decision:"approved",reasonCode:"count_difference"},"",t("Farkı onayla","Differenz freigeben")))+form("count.decide",{countId:c.id,decision:"rejected",reasonCode:"recount_required"},"",t("Yeniden sayım iste","Neu zählen lassen"))+'</td></tr>'));if(!counts.length)content+='<p>'+empty+'</p>';
 }else if(screen==="tasks"&&permission("task.read")){
  const tasks=dailyTasks(db,{actorId:actor.id,storeId,at}).tasks;
  content='<ul class="list">'+tasks.map(x=>'<li><b>'+esc(x.kind)+'</b> · '+esc(x.targetId)+' · '+x.quantity+'</li>').join("")+'</ul>';if(!tasks.length)content+='<p>'+empty+'</p>';
 }else if(screen==="master"&&permission("settings.manage")){
  const label=(text,control)=>'<label>'+text+control+'</label>',text=(k,n,required=true)=>label(n,input(k,"text",required?'required maxlength="200"':'maxlength="200"'));
  const numberField=(k,n,required=true)=>label(n,input(k,"number",'min="0" step="1" '+(required?'required':'')));
  const product=text("id",t("Ürün kodu","Artikel-ID"))+text("gtin","GTIN",false)+text("internalCode",t("Dahili kod","Interner Code"),false)+text("nameDe","Deutsch")+text("nameTr","Türkçe")+numberField("priceCents",t("Satış fiyatı (sent)","Verkaufspreis (Cent)"))+label(t("Tarih türü","Datumsart"),select("dateKind",[["MHD","TETT / MHD"],["USE","STT / Verbrauchsdatum"],["NONE",t("Tarih yok","Kein Datum")],["UNKNOWN",t("Bilinmiyor","Unbekannt")]]))+text("caseGtin",t("Koli barkodu","Karton-GTIN"),false)+numberField("unitsPerCase",t("Koli adedi","Stück pro Karton"),false)+numberField("netCostCents",t("Net maliyet (sent)","Nettokosten (Cent)"),false)+numberField("vatBasisPoints",t("KDV (baz puan)","MwSt (Basispunkte)"),false);
  content='<p class="muted">'+t("Yeni kayıt ekle. Mevcut ürün veya kimlikler üzerine yazılmaz.","Neue Stammdaten anlegen. Bestehende Artikel und Identitäten werden nicht überschrieben.")+'</p><h3>'+t("Ürün ekle","Artikel anlegen")+'</h3>'+form("master.add",{kind:"products"},product,t("Ürünü kaydet","Artikel speichern"))+'<h3>'+t("Tedarikçi ekle","Lieferant anlegen")+'</h3>'+form("master.add",{kind:"suppliers"},text("id",t("Tedarikçi kodu","Lieferanten-ID"))+text("name",t("Adı","Name")),t("Tedarikçiyi kaydet","Lieferant speichern"))+'<h3>'+t("Raf veya depo tanımla","Lagerplatz anlegen")+'</h3>'+form("master.add",{kind:"locations"},text("code",t("Yer kodu","Platzcode"))+label(t("Tür","Art"),select("kindLocation",[["shelf",t("Raf","Regal")],["warehouse",t("Depo","Lager")]])),t("Yeri kaydet","Platz speichern"));
  content+='<p>'+t("Ürün","Artikel")+': '+db.prepare("SELECT COUNT(*) n FROM products").get().n+' · '+t("Tedarikçi","Lieferanten")+': '+db.prepare("SELECT COUNT(*) n FROM suppliers").get().n+' · '+t("Raf/depo","Lagerplätze")+': '+db.prepare("SELECT COUNT(*) n FROM store_locations WHERE store_id=?").get(storeId).n+'</p>';
 }else if(screen==="receipts"){
  const receipts=db.prepare("SELECT r.*,s.name supplier FROM receipts r JOIN suppliers s ON s.id=r.supplier_id WHERE r.store_id=? ORDER BY r.external_ref").all(storeId);
  const suppliers=db.prepare("SELECT id,name FROM suppliers ORDER BY name").all();
  const label=(text,control)=>'<label>'+text+control+'</label>';
  const csvFields=label(t("Tedarikçi","Lieferant"),select("supplierId",suppliers.map(s=>[s.id,s.name])))+label(t("İrsaliye no","Lieferscheinnummer"),input("externalRef","text",'required maxlength="120"'))+label("Excel CSV / TSV",'<textarea name="raw" rows="5" maxlength="65536" required></textarea>')+label(t("Birim sütunu yoksa adet olduğunu doğrula","Stück bestätigen, falls Einheit fehlt"),input("confirmedUnit","checkbox",'value="each"'));
  content='<details'+(result?.preview?' open':'')+'><summary>'+t("İrsaliye aktar","Lieferschein importieren")+'</summary>'+ (suppliers.length?form("receipt.preview",{},csvFields,t("Ön kontrol","Vorprüfung")):'<p>'+t("Önce tedarikçi ve ürün profilleri tanımlanmalı.","Zuerst Lieferanten und Artikelprofile anlegen.")+'</p>')+'</details>';
  if(result?.preview){const p=result.preview,i=result.input;content+='<div class="notice"><h3>'+t("Aktarım kontrolü","Importprüfung")+'</h3>'+table([t("Kod","Code"),t("Adet","Menge"),t("Sonuç","Ergebnis")],p.rows.map(x=>'<tr><td>'+esc(x.code)+'</td><td>'+esc(x.quantity)+'</td><td>'+esc(x.errors.join(", ")||"OK")+'</td></tr>'))+(p.canImport?form("receipt.import",{supplierId:i.supplierId,externalRef:i.externalRef,raw:i.raw,confirmedUnit:i.confirmedUnit,token:p.token},label(t("Kontrolü onaylıyorum","Prüfung bestätigen"),input("confirmed","checkbox",'value="yes" required')),t("Taslağı oluştur","Entwurf erstellen")):'<p>'+t("Sütun ve satır hatalarını düzelt.","Spalten und Zeilen korrigieren.")+'</p>')+'</div>';}
  for(const r of receipts){
   const lines=db.prepare("SELECT l.*,p.name_tr,p.name_de,p.gtin,p.internal_code FROM receipt_lines l JOIN products p ON p.id=l.product_id WHERE l.receipt_id=? ORDER BY l.rowid").all(r.id);
   content+='<details class="receipt" '+(r.status==="closed"?"":"open")+'><summary>'+esc(r.external_ref)+' · '+esc(r.supplier)+' · '+esc(r.status)+'</summary>'+table([t("Ürün","Artikel"),t("Beklenen / kabul","Soll / angenommen"),t("Durum ve işlem","Status und Aktion")],lines.map(l=>{
    const ids={receiptId:r.id,lineId:l.id,receiptVersion:r.version,lineVersion:l.version};
    const active=["draft","review"].includes(r.status)&&["draft","blocked","review"].includes(l.status);
    let controls="";
    if(active&&permission("stock.receive")){
      controls+=form("receipt.post",ids,label(t("Okutulan barkod","Gescannter Barcode"),input("barcode","text",'maxlength="256" required'))+label(t("Birim","Einheit"),select("unit",[["each",t("Adet","Stück")],["case",t("Koli","Karton")]]))+label(t("Miktar","Menge"),input("quantity","number",'min="1" required'))+label(t("Koli barkodu (koli için)","Karton-GTIN (bei Karton)"),input("caseBarcode","text",'maxlength="256"'))+label(t("Fiziksel sayılan adet (varsa)","Gezählte Stück (optional)"),input("countedUnits","number",'min="0"'))+label(t("Parti","Charge"),input("batchCode","text",'maxlength="80" required'))+label(t("Tarih","Datum"),input("expiryDate","date"))+label(t("Tarihi doğruladım","Datum bestätigt"),input("dateConfirmed","checkbox",'value="yes"'))+label(t("Net birim maliyet (sent, varsa)","Netto-Stückkosten (Cent, optional)"),input("netCostCents","number",'min="0"')),t("Mal kabulünü kaydet","Wareneingang buchen"));
      const obs=latestObservation(db,l.id);
      if(obs&&obs.receipt_version===r.version&&obs.line_version===l.version&&["review","blocked"].includes(l.status)){
       const observed=JSON.parse(obs.observed_json),findings=JSON.parse(obs.findings_json);
       controls+='<p class="notice">'+esc(obs.outcome)+' · '+esc(observed.batchCode)+' · '+esc(observed.quantity)+' · '+esc(observed.expiryDate)+' · '+esc(findings.map(f=>f.code).join(", "))+'</p>';
       const approval=db.prepare("SELECT id FROM receipt_approvals WHERE observation_id=?").get(obs.id);
       if(obs.outcome==="awaiting_approval"&&!approval&&permission("receipt.approve"))controls+=form("receipt.approve",{...ids,observationId:obs.id},label(t("Yukarıdaki gözlemi onaylıyorum","Obige Beobachtung bestätigen"),input("confirmed","checkbox",'value="yes" required')),t("Gözlemi onayla","Beobachtung freigeben"));
       if(approval)controls+=form("receipt.postApproved",{...ids,observationId:obs.id,approvalId:approval.id},"",t("Onaylı kabulü kaydet","Freigegebenen Eingang buchen"));
      }
      if(permission("receipt.reject"))controls+=form("receipt.reject",ids,label(t("Ret nedeni","Ablehnungsgrund"),select("reasonCode",[["missing",t("Eksik","Fehlt")],["wrong_product",t("Yanlış ürün","Falscher Artikel")],["damage",t("Hasar","Schaden")],["expired",t("Tarih geçmiş","Abgelaufen")],["supplier_refused",t("Tedarikçi reddi","Lieferant verweigert")],["other",t("Diğer","Sonstiges")]])),t("Satırı reddet","Zeile ablehnen"));
    }
    return '<tr><td>'+esc(de?l.name_de:l.name_tr)+'<br><small>'+esc(l.gtin??l.internal_code)+'</small></td><td>'+l.expected_qty+' / '+esc(l.received_qty??"—")+'</td><td>'+esc(l.status)+controls+'</td></tr>';
   }))+(["draft","review"].includes(r.status)&&lines.length&&lines.every(l=>["accepted","rejected"].includes(l.status))&&permission("receipt.close")?form("receipt.close",{receiptId:r.id,receiptVersion:r.version},"",t("İrsaliyeyi kapat","Lieferschein abschließen")):"")+'</details>';
  }
  if(!receipts.length)content+='<p>'+empty+'</p>';
 }
 const title=manager?t("Market yönetimi","Warenwirtschaft"):warehouse?t("Depo","Lager"):t("Kasa stok sorgulama","Kassenbestandsabfrage");
 const stat=manager?'<div class="stats"><div><small>'+t("Fiziksel stok","Physischer Bestand")+'</small><b>'+model.rows.reduce((n,r)=>n+r.physical,0)+'</b></div><div><small>'+t("POS incelemeleri","POS-Prüfungen")+'</small><b>'+model.pendingPosReviews+'</b></div><div><small>'+t("Yayın güvenilirliği","Publikationsstatus")+'</small><b>'+ (model.publicationReady?t("Hazır","Bereit"):t("Bekliyor","Nicht bereit"))+'</b></div></div>':"";
 const tiles='<nav class="tiles">'+screens.map(id=>'<a class="tile" href="'+url(id)+'" '+(screen===id?'aria-current="true"':'')+'>'+tileIcon(id)+'<span>'+labels[id]+'</span></a>').join("")+'</nav>';
 const status=error?'<p class="notice bad" role="alert">'+esc(error)+'</p>':result?'<p class="notice" role="status">'+(result.preview?t("Ön kontrol tamamlandı","Vorprüfung abgeschlossen"):result.status==="blocked"||result.status==="awaiting_approval"?t("İşlem inceleme gerektiriyor","Vorgang erfordert Prüfung"):t("İşlem sonucu","Vorgangsergebnis"))+' · '+esc(result.status??result.countId??result.id??"OK")+'</p>':"";
 return shell({lang,role:manager?"manager":warehouse?"warehouse":"cashier",store:store.name,title,at,controls:{design,theme,screen,q},content:(recoveryPending?'<p class="notice bad">'+t("KURTARMA MODU — Müşteri yayını kapalı; POS ve stok mutabakatı yapın.","WIEDERHERSTELLUNG — Veröffentlichung gesperrt; Kasse und Bestand abgleichen.")+'</p>':"")+stat+tiles+status+'<section class="panel"><h2>'+labels[screen]+'</h2>'+content+'</section>'});
}
function number(f,k){const x=f.get(k);if(!/^\d+$/.test(x??"")||!Number.isSafeInteger(Number(x)))throw Error("INVALID_INPUT");return Number(x);}
function runAction(db,ctx,f){
 const {actor,storeId,at}=ctx,action=f.get("action"),data={actorId:actor.id,storeId,at};
 const lotId=f.get("lotId");
 const lot=()=>{if(!db.prepare("SELECT id FROM lots WHERE id=? AND store_id=?").get(lotId,storeId))throw Error("FORBIDDEN");return {...data,lotId};};
 const movement=()=>({...lot(),id:f.get("id"),expectedVersion:number(f,"expectedVersion"),quantity:number(f,"quantity"),fromLocation:f.get("fromLocation")||null,reasonCode:f.get("reasonCode")});
 switch(action){
 case "pos.retry":{requirePermission(actor,"sale.reconcile",storeId);if(f.get("confirmed")!=="yes")throw Error("CONFIRMATION_REQUIRED");const eventId=f.get("eventId");if(!db.prepare("SELECT id FROM pos_events WHERE id=? AND store_id=?").get(eventId,storeId))throw Error("FORBIDDEN");return retryPosReview(db,{...data,id:f.get("id"),eventId,expectedRevision:number(f,"expectedRevision")});}
 case "hold.release":case "hold.dispose":case "hold.return":{const kind=action==="hold.release"?"release":action==="hold.dispose"?"dispose":"supplier_return";requirePermission(actor,kind==="release"?"stock.release":kind==="dispose"?"stock.dispose":"stock.supplier_return",storeId);if(f.get("confirmed")!=="yes")throw Error("CONFIRMATION_REQUIRED");return holdOperation(db,{...lot(),id:f.get("id"),expectedVersion:number(f,"expectedVersion"),quantity:number(f,"quantity"),holdId:f.get("holdId"),kind,reasonCode:kind==="release"?"verified_safe":f.get("reasonCode"),receiptLineId:kind==="supplier_return"?f.get("receiptLineId"):null});}
 case "batch.verify":requirePermission(actor,"stock.adjust",storeId);return verifyBatch(db,{...lot(),id:f.get("id"),expectedVersion:number(f,"expectedVersion"),physical:number(f,"physical"),batchCode:f.get("batchCode"),expiryDate:f.get("expiryDate")||null});
 case "master.add":{const kind=f.get("kind");if(!["products","suppliers","locations"].includes(kind))throw Error("INVALID_MASTER_KIND");const row=Object.fromEntries(columns[kind].map(k=>[k,f.get(k==="kind"?"kindLocation":k)??""]));return addMasterData(db,{...data,kind,row});}
 case "campaign.prepare":requirePermission(actor,"campaign.propose",storeId);return prepareExpiryCampaign(db,lot());
 case "campaign.approve":requirePermission(actor,"campaign.approve",storeId);return approveExpiryCampaign(db,{...data,campaignId:f.get("campaignId"),acknowledgeBelowCost:f.get("acknowledgeBelowCost")==="yes"});
 case "campaign.confirm":requirePermission(actor,"campaign.publish",storeId);return confirmExpiryPrice(db,{...data,campaignId:f.get("campaignId"),confirmedPriceCents:number(f,"confirmedPriceCents"),confirmedBatchCode:f.get("confirmedBatchCode"),priceAvailableInStore:f.get("priceAvailableInStore")==="yes"});
 case "campaign.cancel":requirePermission(actor,"campaign.cancel",storeId);return cancelExpiryCampaign(db,{...data,campaignId:f.get("campaignId")});
 case "warehouse.move":requirePermission(actor,"stock.move",storeId);return warehouseOperation(db,{...movement(),kind:"move",toLocation:f.get("toLocation")||null});
 case "warehouse.hold":requirePermission(actor,"stock.hold",storeId);return holdOperation(db,{...movement(),kind:"hold"});
 case "count.record":{requirePermission(actor,"stock.count",storeId);const scope=f.get("scope")??"";return recordCount(db,{...lot(),id:f.get("id"),expectedVersion:number(f,"expectedVersion"),physical:number(f,"physical"),scope:scope.startsWith("loc:")?"location":scope,location:scope.startsWith("loc:")?scope.slice(4):null});}
 case "receipt.preview":
 case "receipt.import":{
  requirePermission(actor,"stock.receive",storeId);
  const i={supplierId:f.get("supplierId"),externalRef:f.get("externalRef"),raw:f.get("raw"),confirmedUnit:f.get("confirmedUnit")==="each"?"each":""};
  if(typeof i.raw!=="string"||i.raw.length>65536||!i.externalRef||i.externalRef.length>120)throw Error("INVALID_INPUT");
  const request={...data,...i,options:{confirmedUnit:i.confirmedUnit}};
  return action==="receipt.preview"?{preview:previewReceiptImport(db,request),input:i}:importReceiptCsv(db,{...request,token:f.get("token"),confirmed:f.get("confirmed")==="yes"});
 }
 case "receipt.post":
 case "receipt.approve":
 case "receipt.postApproved":
 case "receipt.reject":
 case "receipt.close":{
  const receiptId=f.get("receiptId"),lineId=f.get("lineId");
  if(!db.prepare("SELECT id FROM receipts WHERE id=? AND store_id=?").get(receiptId,storeId))throw Error("FORBIDDEN");
  const ids={...data,receiptId,receiptVersion:number(f,"receiptVersion")};
  if(action==="receipt.close"){requirePermission(actor,"receipt.close",storeId);return closeReceipt(db,ids);}
  if(!db.prepare("SELECT id FROM receipt_lines WHERE id=? AND receipt_id=?").get(lineId,receiptId))throw Error("FORBIDDEN");
  Object.assign(ids,{lineId,lineVersion:number(f,"lineVersion")});
  if(action==="receipt.reject"){requirePermission(actor,"receipt.reject",storeId);return rejectReceiptLine(db,{...ids,reasonCode:f.get("reasonCode")});}
  requirePermission(actor,"stock.receive",storeId);
  if(action==="receipt.post")return postReceiptLine(db,{...ids,observed:{barcode:f.get("barcode"),unit:f.get("unit")||"each",caseBarcode:f.get("caseBarcode")||null,countedUnits:f.get("countedUnits")?number(f,"countedUnits"):null,quantity:number(f,"quantity"),batchCode:f.get("batchCode"),expiryDate:f.get("expiryDate")||null,dateConfirmed:f.get("dateConfirmed")==="yes",netCostCents:f.get("netCostCents")?number(f,"netCostCents"):null}});
  const obs=latestObservation(db,lineId);
  if(!obs||obs.id!==f.get("observationId")||obs.receipt_version!==ids.receiptVersion||obs.line_version!==ids.lineVersion)throw Error("STALE_OBSERVATION");
  const observed=JSON.parse(obs.observed_json);
  if(action==="receipt.approve"){requirePermission(actor,"receipt.approve",storeId);if(f.get("confirmed")!=="yes")throw Error("CONFIRMATION_REQUIRED");return approveReceiptLine(db,{...ids,observed,observationId:obs.id});}
  const approval=db.prepare("SELECT id FROM receipt_approvals WHERE observation_id=?").get(obs.id);
  if(!approval||approval.id!==f.get("approvalId"))throw Error("APPROVAL_NOT_FOUND");
  return postReceiptLine(db,{...ids,observed,approvalId:approval.id});
 }
 case "count.decide":{requirePermission(actor,"stock.adjust",storeId);const countId=f.get("countId");if(!db.prepare("SELECT c.id FROM stock_counts c JOIN lots l ON l.id=c.lot_id WHERE c.id=? AND l.store_id=?").get(countId,storeId))throw Error("FORBIDDEN");return decideCount(db,{...data,countId,decision:f.get("decision"),reasonCode:f.get("reasonCode")});}
 default:throw Error("FORBIDDEN");
 }
}
const staffCsp={"Content-Security-Policy":"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
export async function localApp(req,res,db,config,u){
 const origin=requestOrigin(req,config);
 if(!origin)return htmlReply(res,403,"Forbidden");
 const credential=staffCredential(req,config);
 if(!credential)return htmlReply(res,401,"Authentication required",{"WWW-Authenticate":'Basic realm="Sahin staff", charset="UTF-8"'});
 const actor=actorFromDb(db,credential.actorId),storeId=config.storeId;
 requirePermission(actor,"stock.read",storeId);
 const ctx={actor,storeId,recoveryPending:config.recoveryPending===true,at:new Date().toISOString(),lang:u.searchParams.get("lang")==="de"?"de":"tr",screen:u.searchParams.get("screen"),design:u.searchParams.get("design"),theme:u.searchParams.get("theme"),q:(u.searchParams.get("q")??"").slice(0,100)};
 if(req.method==="POST"){
  if(req.headers.origin!==origin)return htmlReply(res,403,"Forbidden");
  if(!req.headers["content-type"]?.startsWith("application/x-www-form-urlencoded"))return htmlReply(res,415,"Unsupported media type");
  try{ctx.result=runAction(db,ctx,new URLSearchParams(await body(req,512*1024)));}catch(e){const code=String(e?.message??"");ctx.error=/^[A-Z0-9_]{1,80}$/.test(code)?code:"REQUEST_FAILED";return htmlReply(res,ctx.error==="FORBIDDEN"?403:400,renderApp(db,ctx),staffCsp);}
 }else if(req.method!=="GET")return htmlReply(res,405,"Method not allowed",{Allow:"GET, POST"});
 return htmlReply(res,200,renderApp(db,ctx),staffCsp);
}
