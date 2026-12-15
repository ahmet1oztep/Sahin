import {esc,shell} from "./shell.mjs";
import {errorMessage} from "./messages.mjs";

const passwordFields=t=>'<label>'+t("Yeni PIN (6 rakam)","Neue PIN (6 Ziffern)")+'<input type="password" name="password" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="new-password"></label><label>'+t("PIN’i tekrar girin","PIN wiederholen")+'<input type="password" name="confirm" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="new-password"></label>';
export function passwordScreen(ctx,done,error,embedded=false){
 const t=(tr,de)=>ctx.lang==="de"?de:tr;
 const content=done?'<p class="notice">'+t("PIN kaydedildi. Bağlantıyı kapatıp yeni PIN’inizle giriş yapın.","PIN gespeichert. Verbindung trennen und mit der neuen PIN anmelden.")+'</p>':'<section class="panel">'+(embedded?"":'<p>'+t("Devam etmek için altı haneli bir PIN belirleyin.","Legen Sie eine sechsstellige PIN fest.")+'</p>')+(error?'<p class="notice bad">'+esc(errorMessage(error,ctx.lang))+"</p>":"")+'<form method="post" action="/app?screen=pin&amp;lang='+ctx.lang+'"><input type="hidden" name="action" value="password.change">'+passwordFields(t)+'<button>'+t("PIN’i kaydet","PIN speichern")+'</button></form></section>';
 if(embedded)return content;
 return shell({lang:ctx.lang,title:t("PIN belirle","PIN festlegen"),at:ctx.at,content});
}
export function render(db,ctx){
 const {t,form,actor,personnel,result}=ctx;
 const roles={manager:t("Müdür","Leitung"),warehouse:t("Depo","Lager"),cashier:t("Kasa","Kasse"),auditor:t("Denetçi","Prüfung"),owner:t("İşletme sahibi","Inhaber")};
 const select=(selected)=>'<select name="role">'+Object.entries(roles).filter(([k])=>k!=="owner"&&(actor.role==="owner"||k!=="manager")).map(([k,v])=>'<option value="'+k+'"'+(k===selected?" selected":"")+'>'+v+'</option>').join("")+'</select>';
 const pinField='<label>'+t("PIN (boşsa geçici PIN oluşturulur)","PIN (leer für temporäre PIN)")+'<input type="password" name="pin" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" autocomplete="new-password"></label>';
 const nameField=name=>'<label>'+t("Adı","Name")+'<input name="name" value="'+esc(name)+'" required maxlength="100"></label>';
 const card=(r)=>'<tr><td>'+esc(r.name)+'</td><td>'+esc(r.login)+'</td><td>'+esc(roles[r.role])+'</td><td>'+ (r.active?t("Aktif","Aktiv"):t("Pasif","Inaktiv"))+'</td><td>'+(r.editable?form("personnel.manage",{actorId:r.id,operation:r.active?"disable":"enable"},"",r.active?t("Erişimi kapat","Sperren"):t("Etkinleştir","Aktivieren"))+(r.active?form("personnel.manage",{actorId:r.id,operation:"reset"},pinField,t("PIN’i sıfırla","PIN zurücksetzen")):"")+form("personnel.manage",{actorId:r.id,operation:"rename"},nameField(r.name),t("Adı değiştir","Name ändern"))+form("personnel.manage",{actorId:r.id,operation:"role"},select(r.role),t("Yetkiyi değiştir","Rolle ändern")):"")+'</td></tr>';

 return (result?.activation?'<div class="notice"><strong>'+t("İlk giriş bilgileri (15 dakika geçerli, yalnız şimdi gösterilir)","Erstanmeldung (15 Minuten gültig, nur jetzt sichtbar)")+'</strong><p>'+t("Giriş adı","Anmeldename")+': <b>'+esc(result.login)+'</b> · '+t("Geçici PIN","Temporäre PIN")+': <b>'+esc(result.activation)+'</b></p></div>':"")+
 '<h3>'+t("Personel ekle","Personal hinzufügen")+'</h3>'+form("personnel.manage",{operation:"add"},nameField("")+'<label>'+t("Görevi","Rolle")+select("warehouse")+'</label>'+pinField,t("Personeli ekle","Personal hinzufügen"))+
 '<div style="overflow:auto"><table><thead><tr><th>'+t("Ad","Name")+'</th><th>'+t("Giriş adı","Anmeldename")+'</th><th>'+t("Görev","Rolle")+'</th><th>'+t("Durum","Status")+'</th><th>'+t("İşlemler","Aktionen")+'</th></tr></thead><tbody>'+personnel.map(card).join("")+'</tbody></table></div>'+
 '<details><summary>'+t("Kendi PIN’imi değiştir","Eigene PIN ändern")+'</summary>'+form("password.change",{},passwordFields(t),t("Kaydet","Speichern"))+'</details>';
}
