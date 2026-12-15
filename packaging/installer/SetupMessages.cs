using System;
using System.Collections.Generic;
internal static class SetupMessages {
    static readonly Dictionary<string,string[]> Messages=new Dictionary<string,string[]> {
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
        return Messages.TryGetValue(code,out pair)?pair[german?1:0]+" ("+code+")":code;
    }
}
