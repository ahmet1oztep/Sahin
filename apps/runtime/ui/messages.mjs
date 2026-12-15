// Keep machine error codes stable; show operators a human-readable next action.
const copy={
 FORBIDDEN:["Bu işlem için yetkiniz yok.","Für diesen Vorgang fehlt die Berechtigung."],
 STALE_VERSION:["Kayıt değişti. Sayfayı yenileyip yeniden kontrol edin.","Datensatz geändert. Seite neu laden und erneut prüfen."],
 RECOUNT_REQUIRED:["Stok değişmiş. Yeniden sayım gerekiyor.","Bestand geändert. Erneut zählen."],
 STOCK_NOT_READY:["Kasa bağlantısını ve açık incelemeleri kontrol edin.","Kassenanbindung und offene Prüfungen kontrollieren."],
 MISSING_COST:["Ürünün doğrulanmış maliyeti eksik.","Bestätigte Einkaufskosten fehlen."],
 BELOW_COST_NOT_ALLOWED:["Bu fiyat işletmenin maliyet politikasına uygun değil.","Preis verstößt gegen die Kostenrichtlinie."],
 INVALID_INPUT:["Girilen bilgileri kontrol edin.","Eingaben überprüfen."],
 CONFIRMATION_REQUIRED:["İşlemi fiziksel olarak doğrulayıp onaylayın.","Vorgang physisch prüfen und bestätigen."],
 STALE_OBSERVATION:["Mal kabul kaydı değişti. Güncel kaydı açın.","Wareneingang geändert. Aktuellen Datensatz öffnen."],
 PRICE_CONFIRMATION_REQUIRED:["Kasadaki fiyatı ve parti kodunu doğrulayın.","Kassenpreis und Charge bestätigen."]
};
export function errorMessage(code,lang){
 return (copy[code]??["İşlem tamamlanamadı. Bilgileri kontrol edin veya yetkiliye danışın.","Vorgang nicht abgeschlossen. Angaben prüfen oder Verwaltung kontaktieren."])[lang==="de"?1:0];
}
