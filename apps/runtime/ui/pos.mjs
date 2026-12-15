// pos: render one authorized workspace; all writes go through staff-actions.
import { randomUUID } from "node:crypto";
import { esc,money } from "./shell.mjs";
import { field,select,input,table } from "./forms.mjs";

export function render(db,ctx){
 const {actor,storeId,at,lang,screen,q,result,model,rows,permission,manager,warehouse,de,t,name,form,search,empty}=ctx;
 let content="";
  const source=db.prepare("SELECT source_id FROM pos_sources WHERE store_id=? AND active=1").get(storeId);
  content='<div class="stats"><div><small>'+t("Kaynak","Quelle")+'</small><b>'+esc(source?.source_id??"—")+'</b></div><div><small>'+t("Veri akışı","Datenfluss")+'</small><b>'+ (model.feed.ready?t("Güncel","Aktuell"):t("Hazır değil","Nicht bereit"))+'</b><small>'+esc(model.feed.reason??"")+'</small></div><div><small>'+t("İnceleme","Prüfung")+'</small><b>'+model.pendingPosReviews+'</b></div></div><p>'+t("Bu durum gerçek kesinleşmiş kasa belgeleri ve kaynak kontrol noktalarından hesaplanır. Ödeme veya mali fiş işlemi bu ekranda yapılmaz.","Dieser Status beruht auf finalisierten Kassenbelegen und Quellen-Checkpoints. Keine Zahlung oder Fiskalbelege auf dieser Seite.")+'</p>';
  if(permission("sale.reconcile")){const pending=db.prepare("SELECT e.id,e.external_id,e.kind,e.occurred_at,r.reason_code,r.revision FROM pos_events e JOIN pos_current_results r ON r.event_id=e.id WHERE e.store_id=? AND r.status='review' ORDER BY e.occurred_at LIMIT 100").all(storeId);content+=table([t("Belge","Beleg"),t("Tür","Art"),t("Tarih","Datum"),t("Neden","Grund")],pending.map(x=>'<tr><td>'+esc(x.external_id)+'</td><td>'+esc(x.kind)+'</td><td>'+esc(x.occurred_at)+'</td><td>'+esc(x.reason_code)+form("pos.retry",{id:randomUUID(),eventId:x.id,expectedRevision:x.revision},'<label>'+t("Fiziksel stok ve belgeyi kontrol ettim","Bestand und Beleg geprüft")+input("confirmed","checkbox",'value="yes" required')+'</label>',t("Belgeyi yeniden işle","Beleg erneut verarbeiten"))+'</td></tr>'));}
 return content;
}
