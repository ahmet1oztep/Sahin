// disposition: render one authorized workspace; all writes go through staff-actions.
import { randomUUID } from "node:crypto";
import { esc,money } from "./shell.mjs";
import { field,select,input,table } from "./forms.mjs";

export function render(db,ctx){
 const {actor,storeId,at,lang,screen,q,lot,result,model,rows,permission,manager,warehouse,de,t,name,form,search,empty,url}=ctx;
 let content="";
  const holds=db.prepare("SELECT h.*,l.version,l.lot_code,p.name_tr,p.name_de,h.qty-COALESCE((SELECT SUM(r.qty) FROM stock_hold_releases r WHERE r.hold_id=h.id),0) remaining FROM stock_holds h JOIN lots l ON l.id=h.lot_id JOIN products p ON p.id=l.product_id WHERE l.store_id=? ORDER BY h.opened_at").all(storeId).filter(h=>h.remaining>0&&(!lot||h.lot_id===lot));
  content=(lot?'<a class="decision-link" href="'+url(screen)+'">'+t("Tüm bloke kayıtları","Alle Sperren")+'</a>':"")+'<p class="muted">'+t("Önce ürünü ayırın. Sonra fiziksel kontrol, fire veya tedarikçiye iade kararını kaydedin.","Ware zuerst sperren. Dann Prüfung, Entsorgung oder Lieferantenretoure buchen.")+'</p>'+table([t("Ürün / parti","Artikel / Charge"),t("Bloke adet / neden","Gesperrt / Grund"),t("Yetkili karar","Entscheidung")],holds.map(h=>{
   const ids=()=>({id:randomUUID(),lotId:h.lot_id,holdId:h.id,expectedVersion:h.version});
   const qty='<label>'+t("Adet","Menge")+input("quantity","number",'min="1" max="'+h.remaining+'" required')+'</label>';
   const yes='<label>'+t("Fiziksel işlemi doğruladım","Physische Aktion bestätigt")+input("confirmed","checkbox",'value="yes" required')+'</label>';
   const receipts=db.prepare("SELECT l.id,r.external_ref,s.name FROM receipt_lines l JOIN receipts r ON r.id=l.receipt_id JOIN suppliers s ON s.id=r.supplier_id WHERE l.lot_id=? AND l.status='accepted' ORDER BY r.external_ref").all(h.lot_id);
   let forms=form("hold.release",ids(),qty+yes,t("Güvenli: blokeyi kaldır","Freigeben"));
   if(permission("stock.dispose"))forms+=form("hold.dispose",ids(),qty+'<label>'+t("Neden","Grund")+select("reasonCode",[["damage",t("Hasar","Schaden")],["expiry",t("Tarih","Datum")],["other",t("Diğer","Sonstiges")]])+'</label>'+yes,t("Fire kaydet","Entsorgung buchen"));
   if(permission("stock.supplier_return")&&receipts.length)forms+=form("hold.return",ids(),qty+'<label>'+t("Kaynak irsaliye","Ursprungsbeleg")+select("receiptLineId",receipts.map(r=>[r.id,r.external_ref+" · "+r.name]))+'</label><label>'+t("Neden","Grund")+select("reasonCode",[["damage",t("Hasar","Schaden")],["quality",t("Kalite","Qualität")],["wrong_product",t("Yanlış ürün","Falscher Artikel")],["commercial",t("Ticari","Kaufmännisch")]])+'</label>'+yes,t("Tedarikçiye iade","Lieferantenretoure"));
   return '<tr><td>'+esc(de?h.name_de:h.name_tr)+'<br>'+esc(h.lot_code)+'</td><td>'+h.remaining+' · '+esc(h.reason_code)+'</td><td>'+forms+'</td></tr>';
  }));if(!holds.length)content+='<p>'+empty+'</p>';
 return content;
}
