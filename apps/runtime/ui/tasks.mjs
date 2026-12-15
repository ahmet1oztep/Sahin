// Warehouse tasks use familiar names instead of internal IDs; no task is marked complete by viewing it.
import { pageSlice,pageNavigation } from "./pagination.mjs";
import { taskStockTarget,stockTargetIndex } from "./stock-focus.mjs";
import { esc } from "./shell.mjs";
import { dailyTasks } from "../../../packages/storage/task-service.mjs";
export function render(db,{actor,storeId,at,model,lang,t,name,url,permission,empty,page=1,screen}){
 const tasks=dailyTasks(db,{actorId:actor.id,storeId,at}).tasks;
 const labels={
 review_hold:[t("Bloke ürünü kontrol et","Gesperrte Ware prüfen"),permission("stock.release")?"disposition":"hold"],
 date_review:[t("Tarihi kontrol et, gerekiyorsa ayır","Datum prüfen, ggf. sperren"),"hold"],
 expiry_check:[t("Yaklaşan tarihi doğrula","Nahes Datum prüfen"),"stock"],
 putaway:[t("Ürünü yerleştir","Ware einräumen"),"move"],
 replenish:[t("Rafı tamamla","Regal auffüllen"),"move"],
 receipt_review:[t("Mal kabulü kontrol et","Wareneingang prüfen"),"receipts"],
 receipt_close:[t("İrsaliyeyi kapat","Lieferschein abschließen"),"receipts"],
 shortage_followup:[t("Eksik teslimatı takip et","Fehlmenge nachverfolgen"),"receipts"],
 count_review:[t("Sayım farkını kontrol et","Zähldifferenz prüfen"),permission("stock.adjust")?"counts":"count"]
 };
 const paging=pageSlice(tasks,page),index=stockTargetIndex(model.rows);
 const nav=pageNavigation(paging,{url,screen,t});
 if(!tasks.length)return '<p>'+empty+'</p>';
 return '<p class="muted">'+t("En acil iş üstte. Ürünü kontrol et, ilgili işlemi aç ve kaydet.","Dringendste Aufgabe zuerst. Ware prüfen, Vorgang öffnen und buchen.")+'</p><div class="decision-list">'+paging.rows.map(x=>{
  const [label,screen]=labels[x.kind]??[x.kind,"stock"];
  const {row,lot,q}=taskStockTarget(x,index);
  const product=row?name(row):x.targetId;
  const href=url(screen,{lot,q});
  return '<article><div><b>'+esc(label)+'</b><small>'+esc(product)+(lot?' · '+esc(row.batchCode):"")+(x.location?' · '+esc(x.location):"")+(x.expiryDate?' · '+esc(x.expiryDate):"")+'</small></div><div><b>'+x.quantity+' '+t("adet","Stück")+'</b><a class="decision-link" href="'+href+'">'+t("İşlemi aç","Vorgang öffnen")+'</a></div></article>';
 }).join("")+'</div>'+nav;
}
