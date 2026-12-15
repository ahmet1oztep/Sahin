using System;
using System.Collections.Generic;
internal static class SetupMessages {
    static readonly Dictionary<string,string[]> Messages=new Dictionary<string,string[]> {
        {"SCM_ACCESS_FAILED",new[]{"Windows hizmet yöneticisine erişilemedi. Yönetici iznini kontrol edin.","Windows-Dienstverwaltung nicht erreichbar. Administratorrechte prüfen."}},
        {"SERVICE_CREATE_FAILED",new[]{"Windows hizmet kaydı oluşturulamadı. Windows hata numarası aşağıdadır.","Windows-Dienst konnte nicht registriert werden. Windows-Fehlernummer siehe unten."}},
        {"SERVICE_SID_FAILED",new[]{"Hizmet kimliği ayarlanamadı.","Dienstidentität konnte nicht eingerichtet werden."}},
        {"SERVICE_ACL_FAILED",new[]{"Hizmetin dosya erişim izinleri ayarlanamadı. Klasörü silmeyin; yeniden deneyin.","Dateiberechtigungen konnten nicht gesetzt werden. Ordner nicht löschen; erneut versuchen."}},
        {"SERVICE_START_FAILED",new[]{"Windows hizmeti başlatamadı. Windows hata numarası aşağıdadır.","Windows konnte den Dienst nicht starten. Windows-Fehlernummer siehe unten."}},
        {"SERVICE_START_TIMEOUT",new[]{"Hizmet zamanında başlatılamadı.","Zeitüberschreitung beim Dienststart."}},
        {"SERVICE_CLEANUP_FAILED",new[]{"Yarım hizmet kaydı kaldı. Verileri silmeyin; yeniden başlatıp onarımı deneyin.","Unvollständiger Diensteintrag. Daten nicht löschen; Neustart und Reparatur versuchen."}},
        {"SERVICE_CLEANUP_REVIEW",new[]{"Hizmet durumu doğrulanamadı. Veriler korunuyor; yönetici kontrolü gerekli.","Dienstzustand nicht bestätigt. Daten bleiben erhalten; Administratorprüfung nötig."}},
        {"SERVICE_IDENTITY_MISMATCH",new[]{"Aynı adlı hizmetin hesabı veya ayarları farklı. Güvenlik nedeniyle değiştirilmedi.","Gleichnamiger Dienst hat andere Kontoeinstellungen. Aus Sicherheitsgründen unverändert."}},
        {"SERVICE_PATH_REPAIR_FAILED",new[]{"Eski ŞahinMarket hizmetinin yolu güncellenemedi. Windows hata kodunu kontrol edin.","Der alte SahinMarket-Dienstpfad konnte nicht aktualisiert werden. Prüfen Sie den Windows-Fehlercode."}},
        {"SERVICE_PATH_MISMATCH",new[]{"Aynı adlı hizmet başka bir programa bağlı. Değiştirilmedi.","Gleichnamiger Dienst verweist auf ein anderes Programm. Unverändert."}},
        {"SERVICE_BUSY",new[]{"Hizmet başlatılıyor veya durduruluyor. İşlem bitince tekrar deneyin.","Dienst startet oder stoppt. Danach erneut versuchen."}},
        {"SERVICE_EXITED",new[]{"Hizmet başladı ancak sunucu durdu. Windows Olay Görüntüleyicisi ve veri yapılandırması kontrol edilmeli.","Dienst gestartet, Server jedoch beendet. Ereignisanzeige und Datenkonfiguration prüfen."}},
        {"HEALTH_TLS_FAILED",new[]{"HTTPS sertifikası doğrulanamadı; güvenlik denetimi atlanmadı.","HTTPS-Zertifikat nicht bestätigt; Sicherheitsprüfung bleibt aktiv."}},
        {"HEALTH_UNREACHABLE",new[]{"Sunucuya bağlanılamadı. Adres, port veya hizmet durumunu kontrol edin.","Server nicht erreichbar. Adresse, Port oder Dienstzustand prüfen."}},
        {"TLS_HEALTH_ORIGIN_REQUIRED",new[]{"Hizmet başlatıldı. Sertifikaya uygun HTTPS adresini girip bağlantıyı denetleyin.","Dienst gestartet. Passende HTTPS-Adresse eingeben und Verbindung prüfen."}},
        {"RUNTIME_LOCK_REVIEW",new[]{"Sunucu hâlen açık olabilir veya önceki kapanış yarım kalmış. Veri kilidi silinmedi; çalışan sunucuyu kapatıp tekrar deneyin.","Server läuft möglicherweise noch oder wurde unterbrochen. Datensperre bleibt erhalten; laufenden Server schließen und erneut versuchen."}},
        {"RECOVERY_PENDING",new[]{"Veri kurtarma tamamlanmadan hizmet başlatılmaz.","Dienststart erst nach Abschluss der Datenwiederherstellung."}},
        {"DATABASE_MISSING",new[]{"Veri tabanı bulunamadı. Boş veri tabanı oluşturulmadı; yedek kontrolü gerekir.","Datenbank fehlt. Keine leere Datenbank erstellt; Sicherung prüfen."}},
        {"SETUP_REQUIRED",new[]{"Önce sunucuyu yapılandırın.","Server zuerst konfigurieren."}},
        {"SERVICE_DEMO_REFUSED",new[]{"Deneme verileriyle otomatik hizmet kurulamaz.","Kein automatischer Dienst mit Demodaten."}},
        {"EXTERNAL_APPROVAL_CHANGED",new[]{"Dış dosyalar değişti. Yeniden onaylayın.","Externe Dateien geändert. Erneut bestätigen."}},
        {"REPARSE_POINT",new[]{"Klasör veya dosya yönlendirmesi güvenlik nedeniyle reddedildi.","Datei- oder Ordnerumleitung aus Sicherheitsgründen abgelehnt."}},
        {"INSTALL_NOT_MANAGED",new[]{"Bu klasör Şahin kurulum merkezine ait doğrulanmış kurulum değil.","Ordner ist keine bestätigte Sahin-Installation."}},
        {"INTERRUPTED_UPDATE_REVIEW",new[]{"Yarım kalan güncelleme bulundu. Veri klasörlerini silmeyin.","Unterbrochene Aktualisierung erkannt. Datenordner nicht löschen."}},
        {"STOP_SERVICE_FIRST",new[]{"Önce hizmeti durdurun.","Zuerst Dienst stoppen."}},
        {"CLOSE_DESKTOP_FIRST",new[]{"Önce personel uygulamalarını kapatın.","Zuerst Arbeitsplatzanwendungen schließen."}},
        {"SETUP_TIMEOUT",new[]{"Veri hazırlama zaman aşımına uğradı. Verileri silmeden tekrar deneyin.","Zeitüberschreitung bei der Datenvorbereitung. Ohne Datenlöschung erneut versuchen."}},
        {"INVALID_HEALTH_ORIGIN",new[]{"Geçerli yerel HTTP veya HTTPS adresi girin.","Gültige lokale HTTP- oder HTTPS-Adresse eingeben."}},
        {"UNEXPECTED_HEALTH_RESPONSE",new[]{"Bu adreste beklenen Şahin sunucusu bulunamadı.","An dieser Adresse wurde nicht der erwartete Sahin-Server gefunden."}},
        {"SERVICE_PORT_IN_USE",new[]{"Sunucunun bağlantı noktası başka bir program tarafından kullanılıyor.","Der Server-Port wird bereits von einem anderen Programm verwendet."}},
        {"SERVICE_BIND_DENIED",new[]{"Windows sunucu bağlantı noktasına izin vermedi.","Windows verweigert den Zugriff auf den Server-Port."}},
        {"SERVICE_RUNTIME_FAILED",new[]{"Sunucu işlemi beklenmedik şekilde sonlandı. Kurulum verileri korunuyor.","Serverprozess unerwartet beendet. Einrichtungsdaten bleiben erhalten."}},
        {"SERVICE_ACCESS_DENIED",new[]{"Windows erişimi reddetti. Yönetici onayını ve klasör izinlerini kontrol edin.","Windows verweigert den Zugriff. Administratorfreigabe und Ordnerrechte prüfen."}},
        {"SERVICE_MARKED_DELETE",new[]{"Windows önceki hizmet kaydını henüz kaldırmadı. Bilgisayarı yeniden başlatıp onarımı deneyin.","Windows hat den alten Dienst noch nicht entfernt. Rechner neu starten und Reparatur versuchen."}},
        {"SERVICE_LOGON_FAILED",new[]{"Windows hizmet hesabıyla oturum açamadı. Hesap/politika yönetici kontrolü gerektiriyor.","Windows konnte das Dienstkonto nicht anmelden. Konto/Richtlinie durch Administrator prüfen."}},
        {"SERVICE_RESPONSE_TIMEOUT",new[]{"Windows hizmetten zamanında yanıt alamadı.","Windows hat keine rechtzeitige Dienstantwort erhalten."}},
        {"QUICK_PROFESSIONAL_EXISTS",new[]{"Mevcut market sunucusu bulundu. Verileri korumak için profesyonel kurulumu güncelleyin.","Bestehender Filialserver erkannt. Professionelle Installation aktualisieren, um Daten zu erhalten."}},
        {"QUICK_PROFILE_REQUIRED",new[]{"Windows kullanıcı profili erişilebilir değil. Normal Windows oturumundan uygulamayı açın.","Windows-Benutzerprofil nicht verfügbar. Anwendung in einer regulären Windows-Sitzung starten."}},
        {"QUICK_LOCAL_ONLY",new[]{"Hızlı kurulum yalnız bu bilgisayarda çalışır.","Schnelleinrichtung nur auf diesem Computer."}},
        {"INVALID_STAFF",new[]{"Personel listesindeki ad, görev ve altı haneli PIN’i kontrol edin.","Prüfen Sie Namen, Rolle und sechsstellige PINs in der Personalliste."}},
        {"PASSWORD_INVALID",new[]{"Altı rakamdan oluşan bir PIN girin.","Geben Sie eine sechsstellige PIN ein."}},
        {"DATA_DIRECTORY_EXISTS",new[]{"Mevcut veri klasörü bulundu; silinmedi.","Vorhandener Datenordner erkannt; nicht gelöscht."}},
        {"INVALID_ID",new[]{"Şube kodu ve kullanıcı kodları yalnız harf (A-Z), rakam, tire veya alt çizgi içermeli. 'demo' ayrılmıştır.","Filial- und Benutzer-ID: nur A-Z, Ziffern, Bindestrich oder Unterstrich. 'demo' ist reserviert."}},
        {"INVALID_TEXT",new[]{"Şube adını ve gerekli metin alanlarını doldurun.","Filialname und Pflichttexte ausfüllen."}},
        {"INVALID_TIMEZONE",new[]{"Geçerli saat dilimi girin (örn. Europe/Berlin).","Gültige Zeitzone eingeben (z. B. Europe/Berlin)."}},
        {"INVALID_NUMBER",new[]{"Port veya TSV sayısal alanlarını kontrol edin.","Port oder numerische TSV-Felder prüfen."}},
        {"TLS_PAIR_REQUIRED",new[]{"TLS anahtarı ve sertifika birlikte seçilmeli.","TLS-Schlüssel und Zertifikat gemeinsam auswählen."}},
        {"NETWORK_TLS_REQUIRED",new[]{"Yerel deneme için 127.0.0.1 kullanın; ağ erişimi TLS gerektirir.","Lokal 127.0.0.1 verwenden; Netzwerkzugriff benötigt TLS."}},
        {"TRANSFER_PAIR_REQUIRED",new[]{"Merkez adresi ile şube anahtarını birlikte girin veya ikisini de boş bırakın.","Zentrale und Filialschlüssel gemeinsam angeben oder beide leer lassen."}},
        {"INPUT_FILE_MISSING",new[]{"Seçilen dosyalardan biri bulunamadı.","Eine ausgewählte Datei fehlt."}},
        {"FILE_ACCESS_DENIED",new[]{"Seçilen dosya veya hedef klasör erişimini kontrol edin.","Zugriff auf Datei oder Zielordner prüfen."}},
        {"INVALID_URL",new[]{"Bağlantı adresinin biçimini kontrol edin.","Adressformat prüfen."}},
        {"MASTER_HEADER_MISMATCH",new[]{"TSV dosyasının başlık satırı şablona uymuyor.","TSV-Kopfzeile entspricht nicht der Vorlage."}},
        {"SETUP_PROCESS_FAILED",new[]{"Kurulum motoru beklenmedik biçimde sonlandı.","Einrichtungsprozess unerwartet beendet."}}
    };
    internal static string Explain(string code,bool german) {
        string[] pair;
        string key=code.Split(':')[0];
        if(key.StartsWith("SERVICE_")||key=="SCM_ACCESS_FAILED") {
            string suffix=code.Contains(":")?code.Substring(code.IndexOf(':')+1).Trim():"";
            switch(suffix){case "5":key="SERVICE_ACCESS_DENIED";break;case "1072":key="SERVICE_MARKED_DELETE";break;case "1069":key="SERVICE_LOGON_FAILED";break;case "1053":key="SERVICE_RESPONSE_TIMEOUT";break;}
        }
        return Messages.TryGetValue(key,out pair)?pair[german?1:0]+" ("+code+")":(german?"Vorgang nicht abgeschlossen. Technischer Hinweis: ":"İşlem tamamlanamadı. Teknik bilgi: ")+code;
    }
}
