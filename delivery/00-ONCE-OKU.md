# Şahin — Pilot teslimat / Pilotübergabe

Durum: geliştirme paketi; gerçek market üretim kabulü henüz yapılmamıştır.
Status: Entwicklungspaket; produktive Filialabnahme steht noch aus.

## Kurulum / Einrichtung
ZIP'i ayrı bir klasöre tamamen açın. SahinKurulum.exe'yi normal açın. Hızlı kurulum yönetici izni istemez.
ZIP vollständig entpacken. SahinKurulum.exe normal öffnen; die Schnelleinrichtung braucht keine Administratorrechte.

| Bileşen / Komponente | Hedef / Ziel |
|---|---|
| SahinMerkez.exe | Program Files/SahinMerkez — merkezi sunucu / Zentralserver |
| SahinMarket.exe | Program Files/SahinMarket — market sunucusu / Filialserver |
| Sahin.exe | Program Files/SahinDesktop — personel / Arbeitsplatz |

Kurulum merkezi hizmeti ve bağlantıyı otomatik hazırlar. Mevcut veri varsa Sunucuyu başlat / onar seçin; klasörü silmeyin. PowerShell gerekmez.
Die Einrichtung startet Dienst und Verbindungsprüfung automatisch. Bei vorhandenen Daten Server starten / reparieren wählen; Ordner nicht löschen. Kein PowerShell nötig.

Sıra: merkez, market, personel. Mevcut kurulumda güncelleme öncesi ayrı doğrulanmış yedek alın.
Reihenfolge: Zentrale, Filiale, Arbeitsplatz. Vor Aktualisierung separate geprüfte Sicherung anlegen.

## Sahada kabul / Abnahme vor Ort
- [ ] Gerçek POS sağlayıcısı, belge kimliği/sıra/parti ve EUR satır tutarları; satış, iade, tekrar, iptal ve eksik belge mutabakatı. / Echte Kassenintegration und Belegabgleich.
- [ ] Windows hizmeti normal kullanıcı ve servis hesabıyla; yeniden başlatma, dosya izinleri, TLS ve ağ erişimi. / Dienst, Neustart, Rechte, TLS und Netz.
- [ ] Barkod okuyucu, fiziksel parti, raf, sayım ve fire; fiyat teyidi ile gerçek kasa fiyatı uyumu. / Scanner, Chargen, Inventur, Verlust und Kassenpreise.
- [ ] İnternet kesintisinde yerel işlem, tekrar bağlanınca sıralı/idempotent aktarım ve günlük Excel. / Offlinebetrieb, Wiederanbindung und Tagesexport.
- [ ] Güncelleme, onarım, yedek geri yükleme ve kesinti sonrası tek güncel veri dizini doğrulaması. / Aktualisierung, Reparatur, Sicherung und Wiederherstellung.
- [ ] Gerçek disk ve eşzamanlı kullanıcılarla uzun süreli yük; yerel 100.000 sentetik parti testi uçtan uca kapasite değildir. / Dauerlast auf realer Hardware; lokaler Test ist keine Ende-zu-Ende-Zertifizierung.
- [ ] Müşteri vitrini, e-posta sağlayıcısı, açık onay, gerçek ekran/DPI. / Kundenansicht, E-Mail, Einwilligung, Bildschirm/DPI.
- [ ] Güvenilir dağıtım ve yayıncı imzası; dosya SHA-256 bütünlüğü yayıncı kimliği değildir. / Vertrauenswürdige Verteilung und Herausgebersignatur.

Mevcut aktarım/Excel sözleşmesi en çok 50.000 parti, ayrıca HTTP boyut sınırına tabidir. İşletme sonuçları gerçekleşmiş kayıtları gösterir, ispatlanmış nedensel tasarruf veya mali muhasebe değildir. Eski kod POS tutarlarını tanımıyorsa güncel kurulum yöneticisi geri dönüşü engeller. Eski kurulum yöneticileriyle bu kontrolü aşmayın.

Ayrıntılı kurulum: 09-Kurulum-Rehberi/GERCEK-KURULUM.md. Kaynak kod, geliştirici rehberi ve testler: 10-Gelistirici-Kaynak-Kodlari. SURUM-BILGISI.txt paket commit'ini gösterir.

## Hızlı kurulum / Schnelleinrichtung
Market adı, yönetici kullanıcı adı ve parola girin. Kur ve başlat; masaüstünde Şahin Market kısayolu oluşur. Yerel sunucu kullanıcı oturumunda, yalnız bu bilgisayarda çalışır. Uygulama kapanınca sunucu kontrollü durur. Eski Program Files kurulumunu silmez veya kopyalamaz. Mevcut sunucu için profesyonel güncelleme/onarım seçin. Müdür Personel yönetiminden kod oluşturur; 15 dakikalık geçici parola ilk girişte değiştirilir.
Filialname, Benutzername und Passwort eingeben; installieren und starten. Desktop-Verknüpfung Sahin Market. Lokaler Server läuft im Benutzerkonto und endet beim Schließen. Bestehende professionelle Installation bleibt erhalten; zur Aktualisierung professionelle Einrichtung wählen. Personalverwaltung erzeugt einen 15 Minuten gültigen Erstzugang.

Mevcut Windows hizmeti olan market: SahinKurulum.exe → Profesyonel sunucu / mevcut kurulumu güncelle → Market sunucusu → Güncelle ve yönetici parolası belirle. Bu işlem hizmeti durdurur, mevcut data dizinini koruyarak kodu günceller, parolayı belirler ve hizmeti başlatır. Ardından kurulum merkezini kapatıp normal açarak Mevcut kurulumu aç düğmesiyle yeni personel uygulamasını çalıştırın. Windows yönetici izni sonraki normal girişlerde gerekmez.


## Mevcut kurulumu güncelleme / Bestehende Installation aktualisieren
Şahin pencerelerini kapatın. Hızlı kurulumda yeni ZIP içindeki SahinKurulum.exe → Güncelle ve aç. Mevcut profesyonel hizmette Kurulum Merkezi → Market sunucusu → Güncelle ve başlat. Hizmet yoksa Sunucuyu başlat / onar seçin. Kurulum merkezini normal açıp Mevcut kurulumu aç ile masaüstü istemcisini de güncelleyin. Yönetici parolası değişmez. Önce ayrı doğrulanmış yedek alın. Uygulama ilk açılışta Windows görev çubuğunu gizlemeden büyütülür.
