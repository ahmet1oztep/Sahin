// receipts: render one authorized workspace; all writes go through staff-actions.
import { randomUUID } from "node:crypto";
import { esc,money } from "./shell.mjs";
import { field,select,input,table } from "./forms.mjs";
import { latestObservation } from "../../../packages/storage/receipt-observations.mjs";
export function render(db,ctx){
 const {actor,storeId,at,lang,screen,q,result,model,rows,permission,manager,warehouse,de,t,name,form,search,empty}=ctx;
 let content="";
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
 return content;
}
