import {esc,shell} from "./shell.mjs";
import {errorMessage} from "./messages.mjs";
import {randomBytes} from "node:crypto";
const passwordFields=t=>'<label>'+t("Yeni parola (en az 12 karakter)","Neues Passwort (mindestens 12 Zeichen)")+'<input type="password" name="password" minlength="12" maxlength="128" required autocomplete="new-password"></label><label>'+t("Parolayı tekrar girin","Passwort wiederholen")+'<input type="password" name="confirm" minlength="12" maxlength="128" required autocomplete="new-password"></label>';
export function passwordScreen(ctx,done,error){
 const t=(tr,de)=>ctx.lang==="de"?de:tr;
 const content=done?'<p class="notice">'+t("Parola kaydedildi. Bağlantıyı kapatıp yeni parolanızla giriş yapın.","Passwort gespeichert. Verbindung trennen und mit neuem Passwort anmelden.")+'</p>':'<section class="panel"><p>'+t("İlk giriş: kendi parolanızı oluşturun.","Erste Anmeldung: eigenes Passwort festlegen.")+'</p>'+(error?'<p class="notice bad">'+esc(errorMessage(error,ctx.lang))+"</p>":"")+'<form method="post" action="/app?lang='+ctx.lang+'"><input type="hidden" name="action" value="password.change">'+passwordFields(t)+'<button>'+t("Parolayı kaydet","Passwort speichern")+'</button></form></section>';
 return shell({lang:ctx.lang,title:t("Parola oluştur","Passwort festlegen"),at:ctx.at,content});
}
export function render(db,ctx){
 const {t,form,actor,personnel,result}=ctx;
 const roles={manager:t("Müdür","Leitung"),warehouse:t("Depo","Lager"),cashier:t("Kasa","Kasse"),auditor:t("Denetçi","Prüfung"),owner:t("İşletme sahibi","Inhaber")};
 const select=(selected)=>'<select name="role">'+Object.entries(roles).filter(([k])=>k!=="owner"&&(actor.role==="owner"||k!=="manager")).map(([k,v])=>'<option value="'+k+'"'+(k===selected?" selected":"")+'>'+v+'</option>').join("")+'</select>';
 const card=(r)=>'<tr><td>'+esc(r.name)+'</td><td>'+esc(r.id)+'</td><td>'+esc(roles[r.role])+'</td><td>'+ (r.active?t("Aktif","Aktiv"):t("Pasif","Inaktiv"))+'</td><td>'+(r.editable?form("personnel.manage",{actorId:r.id,operation:r.active?"disable":"enable"},"",r.active?t("Erişimi kapat","Sperren"):t("Etkinleştir","Aktivieren"))+(r.active?form("personnel.manage",{actorId:r.id,operation:"reset"},"",t("Yeni giriş kodu","Neuer Anmeldecode")):"")+form("personnel.manage",{actorId:r.id,operation:"role"},select(r.role),t("Yetkiyi değiştir","Rolle ändern")):"")+'</td></tr>';
 const code="P"+randomBytes(4).toString("hex").toUpperCase();
 return (result?.activation?'<div class="notice"><strong>'+t("İlk giriş bilgileri (15 dakika geçerli, yalnız şimdi gösterilir)","Erstanmeldung (15 Minuten gültig, nur jetzt sichtbar)")+'</strong><p>'+t("Personel kodu","Personal-ID")+': <b>'+esc(result.actorId)+'</b> · '+t("Geçici parola","Temporäres Passwort")+': <b>'+esc(result.activation)+'</b></p></div>':"")+
 '<h3>'+t("Personel ekle","Personal hinzufügen")+'</h3>'+form("personnel.manage",{operation:"add",actorId:code},'<label>'+t("Adı","Name")+'<input name="name" required maxlength="100"></label><label>'+t("Görevi","Rolle")+select("warehouse")+'</label>',t("Giriş kodu oluştur","Anmeldecode erstellen"))+
 '<div style="overflow:auto"><table><thead><tr><th>'+t("Ad","Name")+'</th><th>'+t("Kod","ID")+'</th><th>'+t("Görev","Rolle")+'</th><th>'+t("Durum","Status")+'</th><th>'+t("İşlemler","Aktionen")+'</th></tr></thead><tbody>'+personnel.map(card).join("")+'</tbody></table></div>'+
 '<details><summary>'+t("Kendi parolamı değiştir","Eigenes Passwort ändern")+'</summary>'+form("password.change",{},passwordFields(t),t("Kaydet","Speichern"))+'</details>';
}
