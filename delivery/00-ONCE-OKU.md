# Şahin — Pilot teslimat / Pilotübergabe

Durum: geliştirme paketi; gerçek market üretim kabulü henüz yapılmamıştır.
Status: Entwicklungspaket; produktive Filialabnahme steht noch aus.

## Kurulum / Einrichtung
ZIP'i ayrı bir klasöre tamamen açın. SahinKurulum.exe'yi yönetici olarak çalıştırın.
ZIP vollständig in einen separaten Ordner entpacken. SahinKurulum.exe als Administrator starten.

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
