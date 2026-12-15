// On-demand evidence report; no work in the stock mutation or manager landing path.
import { commercialEvidence } from "../../../packages/storage/commercial-evidence.mjs";
import { esc,money } from "./shell.mjs";
import { table } from "./forms.mjs";
export function render(db,{actor,storeId,at,lang,t,url}){
 const {current,prior}=commercialEvidence(db,{actorId:actor.id,storeId,at});
 const fmt=n=>n===null?"—":esc(money(n,lang));
 const units=n=>String(n);
 const rows=[
  [t("Kayda geçen satış adedi","Erfasste Verkaufsmenge"),p=>units(p.saleUnits)],
  [t("Kayda geçen müşteri iadesi adedi","Erfasste Retourenmenge"),p=>units(p.returnUnits)],
  [t("Tutarı bilinen brüt satış","Bekannter Bruttoumsatz"),p=>p.saleUnits>p.saleUnknownUnits?fmt(p.saleGrossCents):"—"],
  [t("Tutarı bilinen müşteri iadesi","Bekannte Erstattungen"),p=>p.returnUnits>p.returnUnknownUnits?fmt(p.refundCents):"—"],
  [t("Kayıtlı brüt satış eksi iadeler","Erfasster Bruttoumsatz abzüglich Retouren"),p=>fmt(p.recordedNetGrossCents)],
  [t("Satış / iade tutarı bilinmeyen adet","Stück ohne Verkaufs-/Retourenbetrag"),p=>p.saleUnknownUnits+" / "+p.returnUnknownUnits],
  [t("POS tarafından bildirilen indirim (brüt)","Von der Kasse gemeldeter Rabatt (brutto)"),p=>p.saleUnits>p.discountUnknownUnits?fmt(p.discountCents):"—"],
  [t("İndirimli satış — bilinen brüt satır toplamı","Rabattverkäufe — bekannter Bruttobetrag"),p=>p.discountedUnits>p.discountedUnknownGrossUnits?fmt(p.discountedGrossCents):"—"],
  [t("İndirimli satış — tutarı eksik adet","Rabattverkäufe — Stück ohne Betrag"),p=>units(p.discountedUnknownGrossUnits)],
  [t("İndirimli satırdaki adet / indirim bilgisi eksik adet","Stück in Rabattpositionen / ohne Rabattangabe"),p=>p.discountedUnits+" / "+p.discountUnknownUnits],
  [t("Tarihi 0–2 gün kalan, partisi doğrulanmış satış adedi","Verkaufte Stücke mit bestätigter Charge bei 0–2 Resttagen"),p=>units(p.confirmedNearDateUnits)],
  [t("Kayıtlı fire adedi","Erfasste Verlustmenge"),p=>units(p.waste.units)],
  [t("Fire — bilinen net alış maliyeti","Verlust — bekannter Netto-Einkaufswert"),p=>p.waste.units>p.waste.unknownCostUnits?fmt(p.waste.knownCostCents):p.waste.units?"—":fmt(0)],
  [t("Tarih nedeniyle kayıtlı fire (adet)","Erfasster Datumsverlust (Stück)"),p=>units(p.waste.byReason.expiry?.units??0)],
  [t("Fire — maliyeti bilinmeyen adet","Verlust — Stück ohne Kosten"),p=>units(p.waste.unknownCostUnits)],
  [t("Onaylı sayım eksiği / fazlası (adet)","Freigegebene Fehl-/Mehrmengen (Stück)"),p=>p.countMissingUnits+" / "+p.countExtraUnits],
  [t("POS mutabakatına bağlanan sayım adedi","Mit Kassenbelegen abgeglichene Zählmenge"),p=>units(p.countSettledUnits)],
  [t("İncelemedeki POS belgesi / reddedilen deneme","Offene Kassenbelege / abgelehnte Versuche"),p=>p.unresolvedDocuments+" / "+p.rejectedAttempts]
 ];
 return '<p class="muted">'+t("Son iki tamamlanmış 7 günlük dönem; yalnız kayıtlı işlemler. Tarih şubenin saat dilimine göredir. Kasa bütünlüğü veya nedensel tasarruf garantisi değildir.","Zwei abgeschlossene 7-Tage-Zeiträume; nur erfasste Vorgänge. Filialzeitzone. Kein Nachweis vollständiger Kassendaten oder kausaler Einsparung.")+'</p>'+
 table([t("Ölçüm","Kennzahl"),esc(current.from+" – "+current.to),esc(prior.from+" – "+prior.to)],rows.map(([label,value])=>'<tr><td>'+esc(label)+'</td><td>'+value(current)+'</td><td>'+value(prior)+'</td></tr>'))+
 '<p class="notice">'+t("İndirim bilgisi kasa belgesinden gelir; Şahin kampanyasına atfedilmez. Yakın tarihli satışlar iade düşülmeden gösterilir. Fire ve sayım değerleri kaydedilen brüt hareketlerdir; sonraki düzeltmeleri netleştirmez. Sayım farkı parasal zarara çevrilmez. — veri yok veya eksik demektir.","Rabatt stammt aus Kassenbelegen, keine Zuordnung zu Sahin-Aktionen. Nahe Datumsverkäufe vor Retouren. Verlust und Zählung sind erfasste Bruttobewegungen, ohne spätere Korrekturen. Zähldifferenzen werden nicht als Geldverlust bewertet. — bedeutet fehlende oder unvollständige Daten.")+'</p>'+
 '<a class="decision-link" href="'+url("decisions")+'">'+t("Bugünkü kararlara dön","Zurück zu Entscheidungen")+'</a>';
}
