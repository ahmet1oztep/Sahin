"use strict";
const $ = id => document.getElementById(id);
const api = window.sahinWindow;
const copy = {
  tr: {
    headline:"Mağazana bağlan", intro:"Personel kodun ve parolanla giriş yap.",
    "address-label":"Sunucu adresi", "actor-label":"Personel kodu", "token-label":"Parola", connect:"Bağlan",
    note:"Bağlantıyı kapatmak sunucuyu durdurmaz. Parola diske kaydedilmez.",
    CONNECTING:"Bağlanılıyor…", CONNECTED:"Bağlandı.", DISCONNECTED:"",
    INVALID_ADDRESS:"Sunucu adresini kontrol et.", HTTPS_REQUIRED:"Ağ bağlantısı için HTTPS gerekir.",
    INVALID_CREDENTIALS:"Personel kodunu ve parolanı kontrol et.",
    AUTH_FAILED:"Giriş reddedildi. Bilgilerini kontrol et.", CONNECTION_FAILED:"Sunucuya bağlanılamadı. Adresi, sertifikayı ve sunucunun çalıştığını kontrol et.",
    CONTENT_FAILED:"Ekran bağlantısı kesildi. Yeniden bağlan."
  },
  de: {
    headline:"Mit der Filiale verbinden", intro:"Mit Personal-ID und Passwort anmelden.",
    "address-label":"Serveradresse", "actor-label":"Personal-ID", "token-label":"Passwort", connect:"Verbinden",
    note:"Das Schließen beendet den Server nicht. Das Passwort wird nicht gespeichert.",
    CONNECTING:"Verbindung wird aufgebaut…", CONNECTED:"Verbunden.", DISCONNECTED:"",
    INVALID_ADDRESS:"Serveradresse prüfen.", HTTPS_REQUIRED:"Netzwerkverbindungen benötigen HTTPS.",
    INVALID_CREDENTIALS:"Personal-ID und Passwort prüfen.", AUTH_FAILED:"Anmeldung abgelehnt. Daten prüfen.",
    CONNECTION_FAILED:"Server nicht erreichbar. Adresse, Zertifikat und Server prüfen.", CONTENT_FAILED:"Verbindung getrennt. Erneut verbinden."
  }
};
let status = "DISCONNECTED";
function translate() {
  const lang = $("language").value, t = copy[lang];
  document.documentElement.lang = lang;
  for (const id of ["headline","intro","address-label","actor-label","token-label","connect","note"])
    $(id).textContent = t[id];
  $("feedback").textContent = t[status] || "";
}
$("language").addEventListener("change", translate);
$("connect-form").addEventListener("submit", async event => {
  event.preventDefault();
  $("connect").disabled = true;
  const request = { address: $("address").value, actor: $("actor").value, token: $("token").value, lang: $("language").value };
  $("token").value = "";
  try { await api.connect(request); }
  finally { request.token = ""; $("connect").disabled = false; }
});
document.querySelectorAll("[data-command]").forEach(button =>
  button.addEventListener("click", () => void api.command(button.dataset.command)));
api.onState(state => {
  status = state.status;
  if(state.quickOrigin)$("address").value=state.quickOrigin;
  document.body.dataset.connected = String(state.connected);
  document.body.dataset.native = String(state.nativeFrame);
  $("reload").disabled = $("disconnect").disabled = !state.connected;
  $("connection").hidden = state.connected;
  $("maximize-icon").setAttribute("d", state.maximized ? "M9 6h9v9M6 9h9v9H6z" : "M6 6h12v12H6z");
  const maximizeLabel = state.maximized ? "Geri yükle / Wiederherstellen" : "Büyüt / Maximieren";
  $("maximize").setAttribute("aria-label", maximizeLabel);
  $("maximize").title = maximizeLabel;
  translate();
});
