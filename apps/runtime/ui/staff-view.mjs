import { lotScreens, visibleStockRows } from "./stock-focus.mjs";
import { errorMessage } from "./messages.mjs";
// Read-only role routing; screen renderers receive trusted context and cannot dispatch writes.
import { can } from '../../../packages/domain/permissions.mjs';
import { businessDay,readSnapshot } from '../../../packages/storage/db-helpers.mjs';
import { readStockModel } from '../../../packages/storage/stock-read-model.mjs';
import { selection,queryFor } from '../../preview/designs.mjs';
import { shell,esc,tileIcon } from './shell.mjs';
import { field } from './forms.mjs';
import { render as commercial } from "./commercial.mjs";
import { render as decisions } from "./decisions.mjs";
import { render as stock } from './stock.mjs';
import { render as disposition } from './disposition.mjs';
import { render as pos } from './pos.mjs';
import { render as campaigns } from './campaigns.mjs';
import { render as counts } from './counts.mjs';
import { render as tasks } from './tasks.mjs';
import { render as master } from './master.mjs';
import { render as receipts } from './receipts.mjs';
import { render as personnelScreen, passwordScreen } from "./personnel.mjs";
import { renderOnline } from "./online.mjs";
import { registerScreen } from "./register.mjs";
const screenRenderers={online:renderOnline,register:registerScreen,pin:(_db,ctx)=>passwordScreen(ctx,false,null,true),personnel:personnelScreen,decisions,commercial,stock,count:stock,move:stock,hold:stock,disposition,posStatus:pos,campaigns,counts,tasks,master,receipts};
export function renderApp(db,{actor,storeId,at,lang,screen,q,lot="",page=1,result,error,design,theme,recoveryPending,personnelEnabled,personnel,registerEnabled,staffDisplay,online}){
 const de=lang==="de",t=(a,b)=>de?b:a,name=r=>de?r.nameDe:r.nameTr;
 const permission=p=>can(actor,p,storeId),manager=permission("analytics.read"),warehouse=permission("stock.count");
 ({design,theme}=selection(design??(manager?"executive":warehouse?"focus":"compact"),theme??(manager?"obsidian":warehouse?"emerald":"midnight")));
 const store=db.prepare("SELECT name,timezone FROM stores WHERE id=?").get(storeId);if(!store)throw Error("STORE_NOT_FOUND");
 const screens=[...(registerEnabled&&permission("sale.record")&&!manager?["register"]:[]),...(manager?["decisions","commercial"]:warehouse&&permission("task.read")?["tasks"]:[]),"stock",...(permission("campaign.propose")?["campaigns"]:[]),...(permission("stock.adjust")?["counts"]:[]),...(permission("stock.count")?["count"]:[]),...(permission("stock.move")?["move"]:[]),...(permission("stock.hold")?["hold"]:[]),...(permission("stock.release")?["disposition"]:[]),...(permission("stock.receive")?["receipts"]:[]),...(permission("task.read")&&(manager||!warehouse)?["tasks"]:[]),...(registerEnabled&&permission("sale.record")&&manager?["register"]:[]),...(online&&permission("stores.manage")?["online"]:[]),...(personnelEnabled?["pin"]:[]),...(personnelEnabled&&personnel?["personnel"]:[]),...(permission("settings.manage")?["master"]:[]),...(permission("analytics.read")||permission("sale.record")?["posStatus"]:[])];
 screen=screens.includes(screen)?screen:screens[0];
 // Manager decision projection owns its stock snapshot; avoid reading it twice.
 const model=["decisions","commercial","register","pin","personnel","online"].includes(screen)?null:readSnapshot(db,()=>readStockModel(db,{storeId,asOf:businessDay(at,store.timezone),at}));
 if(!lotScreens.has(screen))lot="";
 const labels={online:t("Müşteri sitesi","Kunden-Schaufenster"),register:t("Kasa","Kasse"),pin:t("PIN değiştir","PIN ändern"),personnel:t("Personel yönetimi","Personalverwaltung"),commercial:t("İşletme sonuçları","Betriebsergebnisse"),decisions:t("Bugünkü kararlar","Heutige Entscheidungen"),stock:t("Stok","Bestand"),campaigns:t("Kampanyalar","Aktionen"),counts:t("Sayım onayı","Zählfreigabe"),receipts:t("İrsaliyeler","Lieferscheine"),tasks:t("Görevler","Aufgaben"),count:t("Sayım","Zählung"),move:t("Raf hareketi","Umlagerung"),hold:t("Ayır / bloke et","Sperren"),master:t("Tanımlar","Stammdaten"),disposition:t("Fire / iade","Verlust / Rückgabe"),posStatus:t("Kasa bağlantısı","Kassenanbindung")};
 const url=(id,filter={})=>{
  const params=new URLSearchParams(queryFor(lang,design,theme));
  params.set("screen",id);
  if(filter.lot)params.set("lot",filter.lot);
  if(filter.q)params.set("q",filter.q);
  if(Number.isSafeInteger(filter.page)&&filter.page>1)params.set("page",String(filter.page));
  return "/app?"+esc(params.toString());
 };
 const form=(action,hidden,fields,label)=>'<form method="post" action="'+url(screen,{q,lot,page})+'">'+field("action",action)+Object.entries(hidden).map(([k,v])=>field(k,v)).join("")+fields+'<button>'+label+'</button></form>';
 const search='<form method="get" action="/app">'+field("lang",lang)+field("screen",screen)+field("design",design)+field("theme",theme)+'<label class="scan-field"><span>'+t("Barkod okut veya ürün ara","Barcode scannen oder Artikel suchen")+'</span><input type="search" name="q" value="'+esc(q)+'" maxlength="256" autocomplete="off" spellcheck="false" placeholder="'+t("Ürün, barkod, parti","Artikel, Barcode, Charge")+'"></label><button>'+t("Ara","Suchen")+'</button></form>';
 const rows=model?visibleStockRows(model.rows,{q,lot}):[];
 const empty=t("Kayıt bulunamadı.","Keine Einträge vorhanden.");
 let content="";
 const context={online,staffDisplay,personnel,actor,storeId,at,lang,screen,q,lot,page,result,model,rows,permission,manager,warehouse,de,t,name,form,search,empty,url};
 const renderScreen=screenRenderers[screen];
 content=renderScreen(db,context);
 const title=manager?t("Market yönetimi","Warenwirtschaft"):warehouse?t("Depo","Lager"):t("Kasa stok sorgulama","Kassenbestandsabfrage");
 const stat=manager&&model?'<div class="stats"><div><small>'+t("Fiziksel stok","Physischer Bestand")+'</small><b>'+model.rows.reduce((n,r)=>n+r.physical,0)+'</b></div><div><small>'+t("POS incelemeleri","POS-Prüfungen")+'</small><b>'+model.pendingPosReviews+'</b></div><div><small>'+t("Yayın güvenilirliği","Publikationsstatus")+'</small><b>'+ (model.publicationReady?t("Hazır","Bereit"):t("Bekliyor","Nicht bereit"))+'</b></div></div>':"";
 const tiles='<nav class="tiles" aria-label="'+t("İşlemler","Vorgänge")+'">'+screens.map(id=>'<a class="tile" href="'+url(id)+'" '+(screen===id?'aria-current="true"':'')+'>'+tileIcon(id)+'<span>'+labels[id]+'</span></a>').join("")+'</nav>';
 const status=error?'<p class="notice bad" role="alert">'+esc(errorMessage(error,lang))+' <small>('+esc(error)+')</small></p>':result?'<p class="notice" role="status">'+(result.preview?t("Ön kontrol tamamlandı","Vorprüfung abgeschlossen"):result.status==="blocked"||result.status==="awaiting_approval"?t("İşlem inceleme gerektiriyor","Vorgang erfordert Prüfung"):t("İşlem sonucu","Vorgangsergebnis"))+' · '+esc(result.status??result.countId??result.id??"OK")+'</p>':"";
 return shell({lang,role:manager?"manager":warehouse?"warehouse":"cashier",store:store.name,title,at,controls:{design,theme,screen,q,lot},content:(recoveryPending?'<p class="notice bad">'+t("KURTARMA MODU — Müşteri yayını kapalı; POS ve stok mutabakatı yapın.","WIEDERHERSTELLUNG — Veröffentlichung gesperrt; Kasse und Bestand abgleichen.")+'</p>':"")+(stat?'<details class="detail-summary"><summary>'+t("Stok ve bağlantı özeti","Bestands- und Verbindungsübersicht")+'</summary>'+stat+'</details>':"")+tiles+status+'<section class="panel"><h2>'+tileIcon(screen)+labels[screen]+'</h2>'+content+'</section>'});
}
