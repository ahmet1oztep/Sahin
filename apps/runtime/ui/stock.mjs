// stock: render one authorized workspace; all writes go through staff-actions.
import { pageSlice,pageNavigation } from "./pagination.mjs";
import { searchStock } from "./stock-focus.mjs";
import { randomUUID } from "node:crypto";
import { esc,money } from "./shell.mjs";
import { field,select,input,table } from "./forms.mjs";
import { warehouseStock } from "../../../packages/storage/warehouse-service.mjs";
export function render(db,ctx){
 const {actor,storeId,at,lang,screen,q,lot,result,model,rows,permission,manager,warehouse,de,t,name,form,search,empty,url,page=1}=ctx;
 let content="";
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
  const focused=lot?'<p class="notice">'+t("Seçili parti: yalnız bu parti gösteriliyor.","Gewählte Charge: nur diese Charge wird angezeigt.")+' <a class="decision-link" href="'+url(screen)+'">'+t("Tüm partiler","Alle Chargen")+'</a></p>':"";
  const mutating=["count","move","hold"].includes(screen);
  const choose=mutating&&rows.length>1&&!lot;
  const scan=lot?null:searchStock(model.rows,q);
  const guidance=scan?.kind==="unresolved"
   ?'<p class="notice bad">'+t("Barkod çözümlenemedi. Etiketi kontrol edin veya ürün adıyla arayın.","Barcode nicht auflösbar. Etikett prüfen oder Artikelnamen suchen.")+'</p>'
   :choose?'<p class="muted">'+t("İşlem yapacağınız fiziksel partiyi seçin. Barkod tek başına parti kanıtı değildir.","Physische Charge für den Vorgang auswählen. Ein Barcode allein ist kein Chargennachweis.")+'</p>':"";
  // Only one selected lot gets a write form; browsing is read-only.
  const action=r=>choose?'<a class="decision-link" href="'+url(screen,{lot:r.lotId})+'">'+t("Bu partiyi aç","Diese Charge öffnen")+'</a>':operations(r);
  const back=lot&&permission("task.read")?'<a class="decision-link" href="'+url("tasks")+'">'+t("Görevlere dön","Zurück zu Aufgaben")+'</a>':"";
  const paging=pageSlice(rows,page);
  content=focused+back+search+guidance+table([t("Ürün / parti","Artikel / Charge"),t("Tarih","Datum"),t("Fiziksel / kullanılabilir","Physisch / verfügbar"),t("Fiyat","Preis"),t("İşlem","Aktion")],paging.rows.map(r=>'<tr><td><b>'+esc(name(r))+'</b><br><small>'+esc(r.batchCode)+' · '+esc(r.gtin??r.internalCode)+'</small></td><td>'+esc(r.dateKind)+' '+esc(r.expiryDate)+'</td><td>'+r.physical+' / '+r.available+'<br><small>'+t("Bloke","Gesperrt")+': '+r.held+'</small></td><td>'+money(r.priceCents,lang)+'</td><td>'+action(r)+'</td></tr>'))+pageNavigation(paging,{url,screen,q,lot,t});
  if(!rows.length)content+='<p>'+empty+'</p>';
 return content;
}
