// Manager landing page: decisions first, detail only when requested.
import { managerDecisions } from "../../../packages/storage/manager-decisions.mjs";
import { renderPriorityQueue } from "./decision-queue.mjs";
import { esc,money } from "./shell.mjs";
export function render(db,{actor,storeId,at,lang,t,name,permission,url}){
 const d=managerDecisions(db,{actorId:actor.id,storeId,at}),s=d.summary;
 const fmt=c=>esc(money(c,lang)),n=k=>d.campaigns.find(x=>x.status===k)?.n??0;
 const link=(screen,label,filter={})=>'<a class="decision-link" href="'+url(screen,filter)+'">'+label+'</a>';
 const card=(title,value,detail,action="")=>'<article class="decision-card"><small>'+title+'</small><strong>'+value+'</strong><p>'+detail+'</p>'+action+'</article>';
 const warning=!d.ready?'<p class="notice bad">'+t("Kasa verisi doğrulanmadı. Yeni teklifler güvenle yayınlanamaz.","Kassendaten nicht bestätigt. Neue Angebote können nicht sicher veröffentlicht werden.")+' '+link("posStatus",t("Bağlantıyı incele","Kassenanbindung prüfen"))+'</p>':"";
 const riskLabel=t("Tarihi geçmiş veya 2 gün içinde tarihli stok","Abgelaufener oder binnen 2 Tagen datierter Bestand");
 let html=warning+'<h3>'+t("Önce yapılacaklar","Zuerst erledigen")+'</h3>'+renderPriorityQueue(d,{t,permission,url})+'<h3>'+t("Bugünün özeti","Tagesübersicht")+'</h3><div class="decision-grid">'+
 card(riskLabel,s.units+' '+t("adet","Stück"),t("Bilinen net alış maliyeti: ","Bekannter Netto-Einkaufswert: ")+fmt(s.knownCostCents)+(s.unknownCostUnits?' · '+s.unknownCostUnits+' '+t("adet maliyeti bilinmiyor","Stück ohne Kostenangabe"):""),permission("task.read")?link("tasks",t("Kontrol edilecek ürünler","Aufgaben ansehen")):"")+
 card(t("İndirimli satış üst sınırı","Maximaler Angebotsumsatz"),d.ready?fmt(s.suggestedGrossCents):"—",t("Uygun adetlerin tamamı satılırsa; tahmin veya kâr değildir.","Bei Verkauf aller geeigneten Stücke; keine Prognose oder Gewinn."),permission("campaign.propose")?link("campaigns",t("Kampanya kararları","Aktionen prüfen")):"")+
 card(t("Onay bekleyen kampanya","Aktionen zur Freigabe"),n("pending"),t("Kasa fiyatı teyidi bekleyen: ","Kassenpreisbestätigung offen: ")+n("approved"),permission("campaign.propose")?link("campaigns",t("Karar ver","Entscheiden")):"")+
 card(t("Sayım farkı","Zähldifferenzen"),permission("stock.adjust")?d.counts.length:"—",t("Fiziksel kontrol sonrası onaylanır.","Nach physischer Prüfung freigeben."),permission("stock.adjust")?link("counts",t("Farkları incele","Differenzen prüfen")):"")+
 card(t("Rafa taşıma / tamamlama","Einräumen / Nachfüllen"),permission("task.read")?d.tasks.filter(x=>["putaway","replenish"].includes(x.kind)).length:"—",t("Günlük depo görevleri","Heutige Lageraufgaben"),permission("task.read")?link("tasks",t("Görevleri aç","Aufgaben öffnen")):"")+
 card(t("Bugün kaydedilen fire","Heute erfasster Verlust"),fmt(d.waste.knownCostCents),d.waste.unknownCostUnits?t("Maliyeti bilinmeyen adet: ","Stück ohne Kosten: ")+d.waste.unknownCostUnits:t("Bilinen net alış maliyeti","Bekannter Netto-Einkaufswert"))+'</div>';
 html+='<h3>'+t("Önce bunlarla ilgilen","Zuerst prüfen")+'</h3>';
 if(!d.risk.length)return html+'<p>'+t("Yakın tarihli riskli kayıt bulunmadı.","Keine zeitnahen Risikoposten gefunden.")+'</p>';
 html+='<div class="decision-list">'+d.risk.slice(0,12).map(r=>'<article><div><b>'+esc(name(r))+'</b><small>'+esc(r.batchCode)+' · '+esc(r.expiryDate)+' · '+r.units+' '+t("adet","Stück")+'</small></div><div><b>'+ (r.blocked||r.review?t("Ayır ve doğrula","Sperren und prüfen"):r.percent===null?t("Tarihi kontrol et","Datum prüfen"):t("Öneri: %","Vorschlag: ")+r.percent+(lang==="de"?" %":""))+'</b><small>'+ (r.costCents===null?t("Maliyet bilinmiyor","Kosten unbekannt"):fmt(r.costCents*r.units))+'</small>'+link("stock",t("Partiyi incele","Charge prüfen"),{lot:r.lotId})+'</div></article>').join("")+'</div>';
 return html+(d.risk.length>12?link("stock",t("Tüm stoğu aç","Gesamten Bestand öffnen")):"");
}
