// master: render one authorized workspace; all writes go through staff-actions.
import { randomUUID } from "node:crypto";
import { esc,money } from "./shell.mjs";
import { field,select,input,table } from "./forms.mjs";

export function render(db,ctx){
 const {actor,storeId,at,lang,screen,q,result,model,rows,permission,manager,warehouse,de,t,name,form,search,empty}=ctx;
 let content="";
  const label=(text,control)=>'<label>'+text+control+'</label>',text=(k,n,required=true)=>label(n,input(k,"text",required?'required maxlength="200"':'maxlength="200"'));
  const numberField=(k,n,required=true)=>label(n,input(k,"number",'min="0" step="1" '+(required?'required':'')));
  const product=text("id",t("Ürün kodu","Artikel-ID"))+text("gtin","GTIN",false)+text("internalCode",t("Dahili kod","Interner Code"),false)+text("nameDe","Deutsch")+text("nameTr","Türkçe")+numberField("priceCents",t("Satış fiyatı (sent)","Verkaufspreis (Cent)"))+label(t("Tarih türü","Datumsart"),select("dateKind",[["MHD","TETT / MHD"],["USE","STT / Verbrauchsdatum"],["NONE",t("Tarih yok","Kein Datum")],["UNKNOWN",t("Bilinmiyor","Unbekannt")]]))+text("caseGtin",t("Koli barkodu","Karton-GTIN"),false)+numberField("unitsPerCase",t("Koli adedi","Stück pro Karton"),false)+numberField("netCostCents",t("Net maliyet (sent)","Nettokosten (Cent)"),false)+numberField("vatBasisPoints",t("KDV (baz puan)","MwSt (Basispunkte)"),false);
  content='<p class="muted">'+t("Yeni kayıt ekle. Mevcut ürün veya kimlikler üzerine yazılmaz.","Neue Stammdaten anlegen. Bestehende Artikel und Identitäten werden nicht überschrieben.")+'</p><h3>'+t("Ürün ekle","Artikel anlegen")+'</h3>'+form("master.add",{kind:"products"},product,t("Ürünü kaydet","Artikel speichern"))+'<h3>'+t("Tedarikçi ekle","Lieferant anlegen")+'</h3>'+form("master.add",{kind:"suppliers"},text("id",t("Tedarikçi kodu","Lieferanten-ID"))+text("name",t("Adı","Name")),t("Tedarikçiyi kaydet","Lieferant speichern"))+'<h3>'+t("Raf veya depo tanımla","Lagerplatz anlegen")+'</h3>'+form("master.add",{kind:"locations"},text("code",t("Yer kodu","Platzcode"))+label(t("Tür","Art"),select("kindLocation",[["shelf",t("Raf","Regal")],["warehouse",t("Depo","Lager")]])),t("Yeri kaydet","Platz speichern"));
  content+='<p>'+t("Ürün","Artikel")+': '+db.prepare("SELECT COUNT(*) n FROM products").get().n+' · '+t("Tedarikçi","Lieferanten")+': '+db.prepare("SELECT COUNT(*) n FROM suppliers").get().n+' · '+t("Raf/depo","Lagerplätze")+': '+db.prepare("SELECT COUNT(*) n FROM store_locations WHERE store_id=?").get(storeId).n+'</p>';
 return content;
}
