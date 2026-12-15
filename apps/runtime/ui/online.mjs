import {esc} from "./shell.mjs";
export function renderOnline(db,ctx){
 const {t,form,result,online,storeId}=ctx;
 const status=db.prepare("SELECT s.revision,s.state,s.last_error,t.created_at FROM stock_transfer_state s JOIN stock_transfers t USING(store_id,revision) WHERE s.store_id=? AND t.created_at>=? ORDER BY s.revision DESC LIMIT 1").get(storeId,online.updatedAt);
 const transfer=status?'<p>'+esc(status.revision)+' · '+esc(status.state)+' · '+esc(status.created_at)+' '+esc(status.last_error??"")+'</p>':"<p>"+t("Bu ayarlarla henüz stok gönderimi kaydedilmedi.","Für diese Einstellungen wurde noch keine Bestandsübertragung erfasst.")+"</p>";
 const info=result?.onlineCheck?'<p>'+ (result.onlineCheck.published?t("Merkez erişilebilir. Şube yayını açık.","Zentrale erreichbar. Filiale veröffentlicht."):t("Merkez erişilebilir. Şube yayını henüz açık değil.","Zentrale erreichbar. Filiale noch nicht veröffentlicht."))+'</p>':"";
 const fields='<label>'+t("Müşteri sitesi adresi","Adresse des Kunden-Schaufensters")+'<input type="url" name="site" required maxlength="2048" value="'+esc(online.site)+'"></label>'+
  '<label>'+t("Stok API adresi","Bestands-API-Adresse")+'<input type="url" name="api" required maxlength="2048" value="'+esc(online.endpoint)+'"></label>'+
  '<label>'+t("Merkezin verdiği şube anahtarı","Filialschlüssel der Zentrale")+'<input type="password" name="stockKey" maxlength="64" autocomplete="new-password"></label>';
 return '<p>'+t("Merkez sunucudaki şube kodu yerel kurulumdaki kodla eşleşmelidir. Aynı API adresinde mevcut anahtarı korumak için anahtar alanını boş bırak.","Die Filial-ID auf dem Zentralserver muss zur lokalen Einrichtung passen. Lassen Sie den Schlüssel bei gleicher API-Adresse leer, um ihn zu behalten.")+'</p>'+
  form("online.save",{},fields,t("Bağlantıyı kaydet","Verbindung speichern"))+
  (online.endpoint?form("online.test",{},"",t("Merkez ve yayın durumunu denetle","Zentrale und Veröffentlichung prüfen"))+form("online.disable",{},'<label><input type="checkbox" name="confirmed" value="yes" required>'+t("Stok gönderimini durdur","Bestandsübertragung stoppen")+'</label>',t("Bağlantıyı devre dışı bırak","Verbindung deaktivieren")):"")+
  info+'<h3>'+t("Son stok aktarımı","Letzte Bestandsübertragung")+'</h3>'+transfer;
}
