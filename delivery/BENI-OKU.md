# ŞahinMarket Windows

## Türkçe

ZIP dosyasını tamamen çıkart ve **SahinKurulum.exe** uygulamasını aç. Hızlı kurulum, marketi ve kasayı tek bilgisayarda çalıştırır. Profesyonel kurulumda market sunucusunu ağdaki sunucuya, masaüstü istemcisini personel bilgisayarlarına kur. İnternet vitrini kullanılacaksa merkez sunucusunu ayrı yayın ortamına kur.

Market ve yönetici adını gir. Altı haneli PIN belirle veya üret. Personeli ad, görev ve PIN ile ekleyebilirsin. Bu liste boş kalabilir. Kasada personel giriş adını ve PIN’ini kullanır. Aynı adlı birden çok kişi varsa Personel yönetimi ekranındaki giriş adını kullan. Eski parolayla ilk girişte yeni PIN belirlenir. Profil ekranından PIN değiştirilebilir.

Kurulum paketindeki `Aktarim-Sablonlari` klasöründe TSV şablonları bulunur. Excel’de barkod hücrelerini metin olarak tut. Profesyonel kurulumda ilgili dosyayı seç. Yönetici panelindeki Tanımlar ekranından tekil kayıt eklenir. Ürün kartı, satılabilir parti ve stok hareketi kayıttan önce hazır olmalıdır.

**Deneme marketini aç** ile süt, ekmek, su, çikolata ve ayçiçek yağı önceden stoklu gelir. Bu oturumun verileri ayrı bir geçici dizinde tutulur ve pencere normal kapandığında kaldırılır.

Yerleşik Kasa ekranında barkod okut veya ürün adı ara. Sepeti kontrol et. Nakit ödemede alınan tutarı gir, kart ödemesinde harici terminal onayını işaretle. Son işlemlerden satışlara bakılabilir. Müdür veya işletme sahibi, doğrulanmış orijinal partiye bağlı iade kaydedebilir. Ödeme cihazı ve mali fiş sağlayıcısı için işletmenin mevcut altyapısı gerekir.

Müşteri vitrini merkez sunucusunun sunduğu web sayfasıdır. Yayın sunucusunda TLS sertifikası ve DNS yönlendirmesi yapılandırılır. Merkezde oluşturulan şubeye ait stok anahtarını market sunucusundaki stok aktarım ayarına ve merkez adresini `https://alan-adı/api/v1/stock` biçiminde gir. Anahtarı özel dosyada koru. Önce merkez ve market `/health` uçlarını kontrol et, sonra imzalı stok aktarımı ve vitrindeki yayın durumunu doğrula. Bu sürümde vitrin, ürün ve kampanya gösterimi içindir. Canlı sipariş ve çevrimiçi ödeme için ek entegrasyon gerekir.

Güncellemeden önce işletme verisini ve yapılandırmayı yedekle. Hızlı kurulumda yeni ZIP’in kurulum merkezinden **Güncelle ve aç** seçilir. Profesyonel kurulumda **Profesyonel sunucu / mevcut kurulumu güncelle** seçilir. Yalnız resmi kaynaktan indirilen paketi kullan. Ağ sunucusu, personel istemcisi kapatılsa da diğer kasalara hizmet verir. Hızlı kurulumdaki yerel sunucu istemciyle kapanır.

Hata olursa ZIP’in tamamını çıkardığını, sunucunun sağlık kontrolünü ve bağlantı adresini kontrol et. Windows hizmeti kurulumu normal yetki yükseltmesini kullanır. Var olan işletme verisi dizinini silmeden **Güncelle / onar** seçeneğini kullan.

## Deutsch

Entpacken Sie die ZIP-Datei vollständig und öffnen Sie **SahinKurulum.exe**. Die Schnelleinrichtung betreibt Filiale und Kasse auf einem Rechner. Bei der professionellen Einrichtung installieren Sie den Filialserver auf dem Netzwerkserver und den Desktop-Client auf den Arbeitsplätzen. Für das Online-Schaufenster installieren Sie den Zentralserver in einer separaten Hosting-Umgebung.

Geben Sie Filial- und Inhabernamen ein. Legen Sie eine sechsstellige PIN fest oder erzeugen Sie eine. Personal kann mit Name, Rolle und PIN hinzugefügt werden. Die Liste darf leer bleiben. An der Kasse melden sich Mitarbeitende mit Anmeldenamen und PIN an. Bei gleichen Namen gilt der angezeigte Anmeldename in der Personalverwaltung. Nach Anmeldung mit dem bisherigen Passwort wird eine PIN festgelegt. Die PIN kann im Benutzerbereich geändert werden.

Der Ordner `Aktarim-Sablonlari` enthält TSV-Vorlagen. Formatieren Sie Barcode-Zellen in Excel als Text. Wählen Sie die jeweilige Datei in der professionellen Einrichtung aus. Einzelne Datensätze legen Sie unter Stammdaten an. Artikel, verkaufsfähige Charge und Bestand müssen vor der Buchung vorhanden sein.

**Schulungsfiliale öffnen** startet eine Übung mit vorbefüllten Beständen für Milch, Brot, Wasser, Schokolade und Sonnenblumenöl. Die Übungsdaten liegen in einem separaten temporären Verzeichnis und werden beim regulären Schließen entfernt.

Scannen Sie in der integrierten Kasse den Barcode oder suchen Sie nach dem Artikelnamen. Prüfen Sie den Warenkorb. Geben Sie bei Barzahlung den erhaltenen Betrag ein. Bestätigen Sie bei Kartenzahlung die Freigabe am externen Terminal. Die letzten Buchungen sind einsehbar. Filialleitung und Inhaber können Rückgaben zu einer bestätigten Originalcharge buchen. Für das Zahlungsgerät und Fiskalbelege ist die Infrastruktur des Betriebs erforderlich.

Das Kunden-Schaufenster wird vom Zentralserver bereitgestellt. Richten Sie auf dem Hosting-Server TLS und DNS ein. Hinterlegen Sie den für die Filiale erzeugten Bestandsschlüssel und die Adresse `https://domain/api/v1/stock` in den Bestandstransfer-Einstellungen des Filialservers. Schützen Sie die Schlüsseldatei. Prüfen Sie zuerst `/health` auf beiden Servern. Prüfen Sie danach den signierten Bestandstransfer und die Veröffentlichung im Schaufenster. Das Schaufenster zeigt in dieser Version Produkte und Aktionen an. Live-Bestellungen und Online-Zahlungen erfordern eine zusätzliche Anbindung.

Sichern Sie Betriebsdaten und Konfiguration vor dem Aktualisieren. Wählen Sie im neuen Schnellinstallationspaket **Aktualisieren und öffnen**. Für eine professionelle Installation wählen Sie **Professioneller Server / Installation aktualisieren**. Verwenden Sie nur Pakete aus der offiziellen Quelle. Der Netzwerkserver versorgt andere Kassen weiter, wenn ein Client geschlossen wird. Bei der Schnelleinrichtung endet der lokale Server mit dem Client.

Prüfen Sie bei Fehlern, ob das Archiv vollständig entpackt ist, ob der Server erreichbar ist und ob die Verbindungsadresse stimmt. Die Einrichtung des Windows-Dienstes verwendet die reguläre Windows-Rechteerhöhung. Nutzen Sie **Aktualisieren / Reparieren**, ohne das Betriebsdatenverzeichnis zu löschen.
