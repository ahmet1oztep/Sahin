// campaigns: render one authorized workspace; all writes go through staff-actions.
import { randomUUID } from "node:crypto";
import { esc,money } from "./shell.mjs";
import { field,select,input,table } from "./forms.mjs";
import { campaignFromRow } from "../../../packages/storage/campaign-stock.mjs";
export function render(db,ctx){
 const {actor,storeId,at,lang,screen,q,lot,result,model,rows,permission,manager,warehouse,de,t,name,form,search,empty,url}=ctx;
 let content="";
  const campaigns=db.prepare("SELECT * FROM campaigns WHERE store_id=? ORDER BY CASE status WHEN 'pending' THEN 0 WHEN 'approved' THEN 1 WHEN 'published' THEN 2 ELSE 3 END, proposed_on DESC").all(storeId).map(campaignFromRow).filter(c=>!lot||c.lotId===lot);
  const statuses={pending:t("Onay bekliyor","Freigabe offen"),approved:t("Kasa fiyatı teyidi bekliyor","Kassenpreisbestätigung offen"),published:t("Yayın kaydı","Veröffentlichung erfasst"),cancelled:t("İptal edildi","Storniert")};
  const active=campaigns.filter(c=>["pending","approved","published"].includes(c.status));
  const history=campaigns.filter(c=>!active.includes(c));
  const renderTable=list=>table([t("Ürün / parti","Artikel / Charge"),t("Fiyat","Preis"),t("Durum","Status"),t("İşlem","Aktion")],list.map(c=>{const r=model.rows.find(r=>r.lotId===c.lotId);let actions="";
   if(c.status==="pending"&&permission("campaign.approve"))actions+=form("campaign.approve",{campaignId:c.id},'<label>'+t("Maliyet altı fiyatı açıkça kabul ediyorum","Unter Einstandspreis ausdrücklich bestätigen")+input("acknowledgeBelowCost","checkbox",'value="yes"')+'</label>',t("Onayla","Freigeben"));
   if(c.status==="approved"&&permission("campaign.publish"))actions+=form("campaign.confirm",{campaignId:c.id},'<label>'+t("Kasada doğrulanan fiyat (sent)","Bestätigter Kassenpreis (Cent)")+input("confirmedPriceCents","number",'min="0" step="1" required')+'</label><label>'+t("Fiziksel parti kodu","Tatsächliche Charge")+input("confirmedBatchCode","text",'required maxlength="80"')+'</label><label>'+t("Fiyat mağazada uygulanıyor","Preis im Markt aktiv")+input("priceAvailableInStore","checkbox",'value="yes" required')+'</label>',t("Fiyatı teyit et","Preis bestätigen"));
   if(["pending","approved","published"].includes(c.status)&&permission("campaign.cancel"))actions+=form("campaign.cancel",{campaignId:c.id},"",t("İptal et","Stornieren"));
   return '<tr><td>'+esc(r?name(r):c.lotId)+'<br><small>'+esc(r?.batchCode)+'</small></td><td>'+money(c.basePriceCents,lang)+' → '+money(c.discountedPriceCents,lang)+'</td><td>'+esc(statuses[c.status]??c.status)+'</td><td>'+actions+'</td></tr>';}));content=(lot?'<a class="decision-link" href="'+url(screen)+'">'+t("Tüm kampanyalar","Alle Aktionen")+'</a>':"");
  content+=active.length?renderTable(active):'<p>'+t("Açık kampanya kaydı yok.","Keine offenen Aktionen.")+'</p>';
  if(history.length)content+='<details><summary>'+t("Geçmiş kampanyalar","Vergangene Aktionen")+' ('+history.length+')</summary>'+renderTable(history)+'</details>';
 return content;
}
