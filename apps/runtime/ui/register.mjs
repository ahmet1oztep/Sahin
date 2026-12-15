import {randomUUID} from "node:crypto";
import {esc,money} from "./shell.mjs";
export function registerScreen(db,ctx){
 const {t,storeId,lang,permission,form,result}=ctx;
 const events=db.prepare("SELECT e.id,e.actor_id,e.kind,e.occurred_at,e.payload_json FROM pos_events e WHERE e.store_id=? AND e.external_id LIKE 'register:%' ORDER BY e.received_at DESC LIMIT 25").all(storeId);
 const entry=e=>{
  const details=JSON.parse(e.payload_json).registerPayment;
  if(!details)return "";
  const returns=permission("sale.reconcile")&&e.kind==="sale"?db.prepare("SELECT a.id,a.qty,p.name_tr,p.name_de FROM pos_allocations a JOIN lots l ON l.id=a.lot_id JOIN products p ON p.id=l.product_id WHERE a.event_id=? AND a.lot_basis='confirmed'").all(e.id):[];
  return '<li><time>'+esc(e.occurred_at)+'</time> · '+esc(ctx.staffDisplay?.[e.actor_id]??e.actor_id)+' · '+(e.kind==="sale"?t("Satış","Verkauf"):t("İade","Rückgabe"))+' · '+money(details.total,lang)+' · '+(details.method==="cash"?t("Nakit","Bar"):t("Kart","Karte"))+
   returns.map(a=>'<details><summary>'+t("İade","Rückgabe")+' · '+esc(lang==="de"?a.name_de:a.name_tr)+'</summary>'+form("register.return",{requestId:randomUUID(),allocationId:a.id},'<label>'+t("Orijinal parti kodu","Originale Chargennummer")+'<input name="batchCode" required maxlength="80"></label><label>'+t("Adet","Menge")+'<input name="quantity" type="number" min="1" max="'+Math.min(a.qty,999)+'" value="1" required></label>',t("İadeyi kaydet","Rückgabe buchen"))+'</details>').join("")+'</li>';
 };
 return '<div data-register lang="'+lang+'" data-saved="'+(result?.status==="sale_saved"?"yes":"no")+'" data-draft-scope="'+esc(storeId+"-"+ctx.actor.id)+'" style="display:grid;gap:16px">'+
  '<form data-register-search role="search"><label>'+t("Barkod okut veya ürün ara","Barcode scannen oder Artikel suchen")+'<input name="query" autofocus autocomplete="off" maxlength="100"></label><button>'+t("Ara","Suchen")+'</button></form>'+
  '<div data-register-results></div><p data-register-feedback role="status"></p><div data-register-cart></div>'+
  form("register.sale",{requestId:randomUUID(),cart:"",tendered:""},'<fieldset><legend>'+t("Ödeme","Zahlung")+'</legend>'+
   '<p><strong>'+t("Toplam","Gesamt")+' <output data-register-total></output></strong></p>'+
   '<label>'+t("Ödeme türü","Zahlungsart")+'<select name="payment"><option value="cash">'+t("Nakit","Bar")+ '</option><option value="card">'+t("Kart","Karte")+'</option></select></label>'+
   '<label data-cash>'+t("Alınan tutar","Erhaltener Betrag")+'<input name="received" inputmode="decimal" autocomplete="off"></label>'+
   '<p data-cash>'+t("Para üstü","Rückgeld")+' <output data-register-change></output></p>'+
   '<label data-card hidden><input type="checkbox" name="cardConfirmed" value="yes">'+t("Kart ödemesi harici terminalde onaylandı","Kartenzahlung am externen Terminal bestätigt")+'</label></fieldset>',t("Satışı tamamla","Verkauf buchen"))+
  '<button type="button" data-register-clear>'+t("Sepeti iptal et","Warenkorb verwerfen")+'</button><details><summary>'+t("Son işlemler","Letzte Vorgänge")+'</summary><ul>'+events.map(entry).join("")+'</ul></details></div>';
}
