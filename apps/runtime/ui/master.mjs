// master: render one authorized workspace; all writes go through staff-actions.
import { esc,money } from "./shell.mjs";
import { catalogColumns } from "../catalog-import.mjs";
import { field,select,input,table } from "./forms.mjs";

export function render(db,ctx){
 const {actor,storeId,at,lang,screen,q,result,model,rows,permission,manager,warehouse,de,t,name,form,search,empty}=ctx;
 let content="";
  const label=(text,control)=>'<label>'+text+control+'</label>',text=(k,n,required=true)=>label(n,input(k,"text",required?'required maxlength="200"':'maxlength="200"'));
  const numberField=(k,n,required=true)=>label(n,input(k,"number",'min="0" step="1" '+(required?'required':'')));
  const product=text("id",t("Ürün kodu","Artikel-ID"))+text("gtin","GTIN",false)+text("internalCode",t("Dahili kod","Interner Code"),false)+text("nameDe","Deutsch")+text("nameTr","Türkçe")+numberField("priceCents",t("Satış fiyatı (sent)","Verkaufspreis (Cent)"))+label(t("Tarih türü","Datumsart"),select("dateKind",[["MHD","TETT / MHD"],["USE","STT / Verbrauchsdatum"],["NONE",t("Tarih yok","Kein Datum")],["UNKNOWN",t("Bilinmiyor","Unbekannt")]]))+text("caseGtin",t("Koli barkodu","Karton-GTIN"),false)+numberField("unitsPerCase",t("Koli adedi","Stück pro Karton"),false)+numberField("netCostCents",t("Net maliyet (sent)","Nettokosten (Cent)"),false)+numberField("vatBasisPoints",t("KDV (baz puan)","MwSt (Basispunkte)"),false);
  content='<p class="muted">'+t("Yeni kayıt ekle. Mevcut ürün veya kimlikler üzerine yazılmaz.","Neue Stammdaten anlegen. Bestehende Artikel und Identitäten werden nicht überschrieben.")+'</p><h3>'+t("Ürün ekle","Artikel anlegen")+'</h3>'+form("master.add",{kind:"products"},product,t("Ürünü kaydet","Artikel speichern"))+'<h3>'+t("Tedarikçi ekle","Lieferant anlegen")+'</h3>'+form("master.add",{kind:"suppliers"},text("id",t("Tedarikçi kodu","Lieferanten-ID"))+text("name",t("Adı","Name")),t("Tedarikçiyi kaydet","Lieferant speichern"))+'<h3>'+t("Raf veya depo tanımla","Lagerplatz anlegen")+'</h3>'+form("master.add",{kind:"locations"},text("code",t("Yer kodu","Platzcode"))+label(t("Tür","Art"),select("kindLocation",[["shelf",t("Raf","Regal")],["warehouse",t("Depo","Lager")]])),t("Yeri kaydet","Platz speichern"));
  const preview=result?.catalogPreview;
  const mapping=preview?Object.entries(catalogColumns).map(([k,label])=>'<label>'+esc(label)+select(k,[["",t("Kullanma","Nicht verwenden")],...preview.headers.map(h=>[h,h])],preview.mapping[k])+'</label>').join(""):"";
  content+='<details'+(preview||result?.catalogSummary?' open':'')+'><summary>'+t("Ürün ve açılış stoku aktar","Artikel und Anfangsbestand importieren")+'</summary>'+
   '<p><a href="/app?catalogTemplate=1">'+t("Excel şablonunu indir","Excel-Vorlage herunterladen")+'</a></p>'+
   form("catalog.preview",{},'<label>'+t("Excel / CSV / TSV dosyası","Excel / CSV / TSV-Datei")+'<input type="file" data-catalog-file accept=".xlsx,.csv,.tsv"></label><p data-catalog-feedback role="status"></p><label>'+t("Ya da başlıklarıyla birlikte Excel tablosunu yapıştır","Oder Excel-Tabelle mit Überschriften einfügen")+'<textarea name="catalog" required rows="8" maxlength="65536">'+esc(result?.catalogInput??"")+'</textarea></label>'+mapping,t("Önizle","Vorschau"))+
   (preview?table([t("Satır","Zeile"),t("Barkod","Barcode"),t("Ürün","Artikel"),t("Stok","Bestand"),t("Sonuç","Ergebnis")],preview.rows.map(r=>'<tr><td>'+r.line+'</td><td>'+esc(r.barcode)+'</td><td>'+esc(r.name)+'</td><td>'+esc(r.quantity)+'</td><td>'+esc(r.errors.join(", ")||(r.current?t("Güncelle","Aktualisieren"):t("Ekle","Anlegen")))+'</td></tr>')):"")+
   (preview?.token?form("catalog.apply",{...preview.mapping,token:preview.token,catalog:result.catalogInput},'<label>'+t("Satırları kontrol ettim","Zeilen geprüft")+'<input name="confirmed" type="checkbox" value="yes" required></label>',t("Aktarımı kaydet","Import buchen")):"")+
   (result?.catalogSummary?'<p>'+t("Eklenen","Angelegt")+' '+result.catalogSummary.added+' · '+t("Güncellenen","Aktualisiert")+' '+result.catalogSummary.updated+' · '+t("Açılış stoku","Anfangsbestand")+' '+result.catalogSummary.opening+' · '+t("Atlanan","Übersprungen")+' '+result.catalogSummary.skipped+'</p>':"")+'</details>';
  content+='<p>'+t("Ürün","Artikel")+': '+db.prepare("SELECT COUNT(*) n FROM products").get().n+' · '+t("Tedarikçi","Lieferanten")+': '+db.prepare("SELECT COUNT(*) n FROM suppliers").get().n+' · '+t("Raf/depo","Lagerplätze")+': '+db.prepare("SELECT COUNT(*) n FROM store_locations WHERE store_id=?").get(storeId).n+'</p>';
 return content;
}
