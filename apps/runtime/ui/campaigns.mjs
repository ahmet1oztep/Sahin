// campaigns: render one authorized workspace; all writes go through staff-actions.
import { randomUUID } from "node:crypto";
import { esc,money } from "./shell.mjs";
import { field,select,input,table } from "./forms.mjs";
import { campaignFromRow } from "../../../packages/storage/campaign-stock.mjs";
export function render(db,ctx){
 const {actor,storeId,at,lang,screen,q,result,model,rows,permission,manager,warehouse,de,t,name,form,search,empty}=ctx;
 let content="";
  const campaigns=db.prepare("SELECT * FROM campaigns WHERE store_id=? ORDER BY proposed_on DESC").all(storeId).map(campaignFromRow);
  content=table([t("Ürün / parti","Artikel / Charge"),t("Fiyat","Preis"),t("Durum","Status"),t("İşlem","Aktion")],campaigns.map(c=>{const r=model.rows.find(r=>r.lotId===c.lotId);let actions="";
   if(c.status==="pending"&&permission("campaign.approve"))actions+=form("campaign.approve",{campaignId:c.id},'<label>'+t("Maliyet altı fiyatı açıkça kabul ediyorum","Unter Einstandspreis ausdrücklich bestätigen")+input("acknowledgeBelowCost","checkbox",'value="yes"')+'</label>',t("Onayla","Freigeben"));
   if(c.status==="approved"&&permission("campaign.publish"))actions+=form("campaign.confirm",{campaignId:c.id},'<label>'+t("Kasada doğrulanan fiyat (sent)","Bestätigter Kassenpreis (Cent)")+input("confirmedPriceCents","number",'min="0" step="1" required')+'</label><label>'+t("Fiziksel parti kodu","Tatsächliche Charge")+input("confirmedBatchCode","text",'required maxlength="80"')+'</label><label>'+t("Fiyat mağazada uygulanıyor","Preis im Markt aktiv")+input("priceAvailableInStore","checkbox",'value="yes" required')+'</label>',t("Fiyatı teyit et","Preis bestätigen"));
   if(["pending","approved","published"].includes(c.status)&&permission("campaign.cancel"))actions+=form("campaign.cancel",{campaignId:c.id},"",t("İptal et","Stornieren"));
   return '<tr><td>'+esc(r?name(r):c.lotId)+'<br><small>'+esc(r?.batchCode)+'</small></td><td>'+money(c.basePriceCents,lang)+' → '+money(c.discountedPriceCents,lang)+'</td><td>'+esc(c.status)+'</td><td>'+actions+'</td></tr>';}));if(!campaigns.length)content+='<p>'+empty+'</p>';
 return content;
}
