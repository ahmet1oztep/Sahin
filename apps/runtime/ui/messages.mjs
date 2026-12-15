// Keep machine error codes stable; show operators a human-readable next action.
const copy={
 ONLINE_ADDRESS_INVALID:["Müşteri sitesi HTTPS adresini ve /api/v1/stock ile biten API adresini kontrol edin.","Prüfen Sie die HTTPS-Adresse des Schaufensters und den API-Pfad /api/v1/stock."],
 ONLINE_KEY_INVALID:["Merkezde bu şube için üretilen 64 karakterli stok anahtarını girin.","Geben Sie den 64-stelligen Bestandsschlüssel dieser Filiale ein."],
 ONLINE_CONNECTION_FAILED:["Merkez yanıt vermedi. Adresi, TLS sertifikasını ve şube kodunu kontrol edin.","Zentrale antwortet nicht. Adresse, TLS-Zertifikat und Filial-ID prüfen."],
 CATALOG_FORMAT:["Başlıkları ve ilk 250 satırı içeren geçerli bir tablo seçin.","Wählen Sie eine gültige Tabelle mit Kopfzeile und bis zu 250 Datenzeilen."],
 CATALOG_CHANGED:["Veriler değişti veya hatalı. Önizlemeyi yeniden oluşturun.","Daten geändert oder ungültig. Vorschau neu erstellen."],
 REGISTER_STOCK_UNAVAILABLE:["Satış kaydedilmedi. Satılabilir stok veya açık sayımı kontrol edin.","Verkauf nicht gebucht. Verkaufbaren Bestand oder offene Inventur prüfen."],
 REGISTER_PRICE_CHANGED:["Fiyat değişti. Sepeti yenileyin ve ödeme tutarını yeniden kontrol edin.","Preis geändert. Warenkorb neu erfassen und Betrag erneut prüfen."],
 REGISTER_PAYMENT_INVALID:["Ödeme türünü ve tutarını kontrol edin.","Zahlungsart und Betrag prüfen."],
 REGISTER_RETURN_INVALID:["İade miktarını ve orijinal parti kodunu kontrol edin.","Rückgabemenge und ursprüngliche Chargennummer prüfen."],
 PASSWORD_INVALID:["Altı rakamdan oluşan bir PIN girin. Geçici PIN’den farklı bir PIN seçin.","Geben Sie sechs Ziffern ein. Wählen Sie eine andere PIN als die temporäre PIN."],
 PASSWORD_MISMATCH:["PIN’ler eşleşmiyor.","Die PINs stimmen nicht überein."],
 PASSWORD_CHANGE_REQUIRED:["Önce kendi parolanızı oluşturun.","Zuerst ein eigenes Passwort festlegen."],
 INVALID_STAFF:["Personel kodu, durum veya yetki uygun değil.","Personal-ID, Status oder Rolle ungültig."],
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
