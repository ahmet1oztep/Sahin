// Optional email channel. No provider is contacted unless an operator configures it.
import { createHash,createHmac,randomBytes,timingSafeEqual } from "node:crypto";
import { readFileSync } from "node:fs";
import { body } from "./http.mjs";
import { htmlReply,esc,shell } from "./ui/shell.mjs";
import { setOfferSubscription } from "../../packages/storage/offer-subscriptions.mjs";
import { queueOfferNotifications,nextOfferNotification,validateNotificationClaim,recordNotificationResult } from "../../packages/storage/offer-notifications.mjs";
import { transaction } from "../../packages/storage/db-helpers.mjs";
const hash=s=>createHash("sha256").update(s).digest("hex");
const emailOk=s=>typeof s==="string"&&s.length<=254&&/^[A-Za-z0-9.!#$%&'*+/=?^_|{}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+$/.test(s);
const sign=(key,s)=>createHmac("sha256",key).update(s).digest("hex");
const validToken=(a,b)=>typeof a==="string"&&/^[a-f0-9]{64}$/.test(a)&&timingSafeEqual(Buffer.from(a),Buffer.from(b));
export function initEmail(db){
 db.exec("CREATE TABLE IF NOT EXISTS email_contacts(id TEXT PRIMARY KEY,store_id TEXT NOT NULL REFERENCES central_stores(id),email TEXT NOT NULL,language TEXT NOT NULL CHECK(language IN('tr','de')),nonce TEXT NOT NULL,requested_at TEXT NOT NULL,verified_at TEXT,withdrawn_at TEXT,last_confirmation_at TEXT,UNIQUE(store_id,email)); CREATE INDEX IF NOT EXISTS email_contact_requested ON email_contacts(requested_at);");
}
export function emailSettings(config){
 if(!config.email?.enabled)return null;
 const c=config.email,u=new URL(c.publicOrigin);
 if(u.protocol!=="https:"||u.origin!==c.publicOrigin||!emailOk(c.from)||typeof c.privacyUrl!=="string"||new URL(c.privacyUrl).protocol!=="https:")throw Error("INVALID_EMAIL_CONFIG");
 const apiKey=readFileSync(c.apiKeyFile,"utf8").trim(),key=readFileSync(c.consentKeyFile,"utf8").trim();
 if(!apiKey.startsWith("re_")||!/^[a-f0-9]{64}$/.test(key))throw Error("INVALID_EMAIL_KEY");
 return {...c,apiKey,key};
}
export async function sendEmail(c,{to,subject,text,id},fetchImpl=fetch){
 const r=await fetchImpl("https://api.resend.com/emails",{method:"POST",redirect:"error",signal:AbortSignal.timeout(10000),headers:{authorization:"Bearer "+c.apiKey,"content-type":"application/json","Idempotency-Key":id},body:JSON.stringify({from:c.from,to:[to],subject,text})});
 return r.ok&&typeof (await r.json()).id==="string";
}
function link(c,row,action){const token=sign(c.key,action+":"+row.id+":"+row.nonce);return c.publicOrigin+"/subscription?"+new URLSearchParams({action,id:row.id,token,lang:row.language}).toString();}
export function requestConsent(db,{storeId,email,lang,at}){
 if(!emailOk(email)||!["tr","de"].includes(lang)||!db.prepare("SELECT id FROM central_stores WHERE id=? AND active=1").get(storeId))throw Error("INVALID_SUBSCRIPTION");
 email=email.trim().toLowerCase();
 return transaction(db,()=>{
  const previous=db.prepare("SELECT * FROM email_contacts WHERE store_id=? AND email=?").get(storeId,email);
  if(previous?.verified_at&&!previous.withdrawn_at)return null;
  if(previous&&Date.parse(at)-Date.parse(previous.requested_at)<3600000)return null;
  const n=db.prepare("SELECT COUNT(*) n FROM email_contacts WHERE requested_at>=?").get(new Date(Date.parse(at)-3600000).toISOString()).n;
  if(n>=30)return null; // bounded requests across the installation; no unlimited confirmation mail
  const id=previous?.id??randomBytes(24).toString("hex"),nonce=randomBytes(24).toString("hex");
  db.prepare("INSERT INTO email_contacts(id,store_id,email,language,nonce,requested_at,verified_at,withdrawn_at,last_confirmation_at) VALUES(?,?,?,?,?,?,NULL,NULL,NULL) ON CONFLICT(id) DO UPDATE SET language=excluded.language,nonce=excluded.nonce,requested_at=excluded.requested_at,verified_at=NULL,withdrawn_at=NULL,last_confirmation_at=NULL").run(id,storeId,email,lang,nonce,at);
  return db.prepare("SELECT * FROM email_contacts WHERE id=?").get(id);
 });
}
export function consentAction(db,c,{action,id,token,at}){
 const row=db.prepare("SELECT * FROM email_contacts WHERE id=?").get(id);
 if(!row||!["confirm","unsubscribe"].includes(action)||!validToken(token,sign(c.key,action+":"+row.id+":"+row.nonce)))throw Error("INVALID_CONSENT_LINK");
 if(action==="confirm"){
  if(row.withdrawn_at||!row.last_confirmation_at||Date.parse(at)-Date.parse(row.requested_at)>86400000)throw Error("INVALID_CONSENT_LINK");
  if(row.verified_at)return {active:true};
  // Core service manages immutable consent revision and pending queue cancellation.
  setOfferSubscription(db,{id:row.id,storeId:row.store_id,language:row.language,active:true,verifiedOptIn:true,at});
  db.prepare("UPDATE email_contacts SET verified_at=? WHERE id=?").run(at,id);
  return {active:true};
 }
 if(!row.withdrawn_at){
  // First block delivery in the address registry; then withdraw the core subscription.
  db.prepare("UPDATE email_contacts SET withdrawn_at=? WHERE id=?").run(at,id);
  setOfferSubscription(db,{id:row.id,storeId:row.store_id,language:row.language,active:false,at});
 }
 return {active:false};
}
export async function subscriptionRoute(req,res,db,c,u,{send=sendEmail}={}){
 const lang=u.searchParams.get("lang")==="de"?"de":"tr",de=lang==="de",t=(a,b)=>de?b:a,at=new Date().toISOString();
 const page=(text,form="",status=200)=>htmlReply(res,status,shell({lang,role:"customer",title:t("Kampanya bildirimleri","Angebotsbenachrichtigungen"),at,content:'<section class="panel"><p>'+esc(text)+'</p>'+form+'<p><a href="'+esc(c.privacyUrl)+'">'+t("Gizlilik bilgileri","Datenschutzhinweise")+'</a></p><a href="/customer?lang='+lang+'">'+t("Vitrine dön","Zu den Angeboten")+'</a></section>'}));
 if(req.method==="GET"){
  const action=u.searchParams.get("action"),id=u.searchParams.get("id"),token=u.searchParams.get("token");
  if(["confirm","unsubscribe"].includes(action)&&id&&token)return page(action==="confirm"?t("Fırsat e-postalarına aboneliği doğrula.","Angebots-E-Mails bestätigen."):t("Abonelikten çıkmayı onayla.","Abmeldung bestätigen."),'<form method="post" action="/subscription?lang='+lang+'"><input type="hidden" name="action" value="'+esc(action)+'"><input type="hidden" name="id" value="'+esc(id)+'"><input type="hidden" name="token" value="'+esc(token)+'"><button>'+t("Onayla","Bestätigen")+'</button></form>');
  const stores=db.prepare("SELECT id FROM central_stores WHERE active=1 ORDER BY id").all();
  return page(t("Yalnız açık izninle güncel fırsatlar e-posta ile gönderilir. İstediğin zaman ayrılabilirsin.","Aktuelle Angebote nur mit Ihrer ausdrücklichen Einwilligung per E-Mail. Jederzeit abmeldbar."),'<form method="post" action="/subscription?lang='+lang+'"><input type="hidden" name="action" value="request"><label>'+t("Mağaza","Filiale")+'<select name="storeId">'+stores.map(s=>'<option value="'+esc(s.id)+'">'+esc(s.id)+'</option>').join("")+'</select></label><label>E-mail<input type="email" name="email" maxlength="254" required></label><label>'+t("Kampanya e-postalarını istiyorum.","Ich möchte Angebots-E-Mails erhalten.")+'<input type="checkbox" name="consent" value="yes" required></label><button>'+t("Doğrulama bağlantısı gönder","Bestätigungslink senden")+'</button></form>');
 }
 if(req.method!=="POST"||req.headers.origin!==c.publicOrigin||!req.headers["content-type"]?.startsWith("application/x-www-form-urlencoded"))return page(t("İstek reddedildi.","Anfrage abgelehnt."),"",403);
 const f=new URLSearchParams(await body(req,4096)),action=f.get("action");
 try{
  if(action==="request"){
   if(f.get("consent")!=="yes")throw Error("CONSENT_REQUIRED");
   const row=requestConsent(db,{storeId:f.get("storeId"),email:f.get("email"),lang,at});
   if(row){
    const subject=t("Şahin — aboneliğini doğrula","Sahin — Anmeldung bestätigen"),text=t("Kampanya e-postalarını almak için bağlantıyı aç ve onayla:","Öffnen und bestätigen Sie diesen Link für Angebots-E-Mails:")+"\n"+link(c,row,"confirm")+"\n"+t("Bu isteği sen yapmadıysan mesajı yok say.","Wenn Sie dies nicht angefordert haben, ignorieren Sie diese Nachricht.");
    if(await send(c,{to:row.email,subject,text,id:"confirm-"+row.id+"-"+row.nonce}))db.prepare("UPDATE email_contacts SET last_confirmation_at=? WHERE id=? AND nonce=?").run(at,row.id,row.nonce);
   }
   return page(t("Uygunsa doğrulama bağlantısı gönderilir. Gelen kutunu kontrol et.","Falls möglich, wird ein Bestätigungslink gesendet. Bitte Postfach prüfen."));
  }
  const result=consentAction(db,c,{action,id:f.get("id"),token:f.get("token"),at});
  return page(result.active?t("Abonelik doğrulandı.","Anmeldung bestätigt."):t("Abonelik sona erdi.","Abmeldung bestätigt."));
 }catch{return page(t("İşlem tamamlanamadı. Bağlantıyı veya bilgileri kontrol et.","Vorgang nicht möglich. Bitte Link oder Angaben prüfen."),"",400);}
}
export function startEmailLoop(db,c,{send=sendEmail}={}){
 if(!c)return ()=>{};
 let busy=false,stopped=false;
 const tick=async()=>{
  if(busy||stopped)return;busy=true;
  try{
   const at=new Date().toISOString();
   // Only configured, active email addresses qualify. Unverified/withdrawn recipients cannot be sent offers.
   for(const s of db.prepare("SELECT id FROM central_stores WHERE active=1").all())queueOfferNotifications(db,{storeId:s.id,at});
   // Provider idempotency window is finite: never retry an old marketing message past 12h.
   db.prepare("UPDATE offer_notifications SET state='cancelled' WHERE state='pending' AND created_at<?").run(new Date(Date.parse(at)-12*3600000).toISOString());
   // Bound each tick to 30 messages; the provider remains the rate-limit authority.
   for(let i=0;i<30&&!stopped;i++){
   const job=nextOfferNotification(db,{at:new Date().toISOString()});if(!job)break;
   const contact=db.prepare("SELECT * FROM email_contacts WHERE id=? AND verified_at IS NOT NULL AND withdrawn_at IS NULL").get(job.subscriptionId);
   const current=validateNotificationClaim(db,{id:job.id,claimToken:job.claimToken,at:new Date().toISOString()});
   if(!contact||!current){if(!contact)db.prepare("UPDATE offer_notifications SET state='cancelled' WHERE id=? AND claim_token=?").run(job.id,job.claimToken);continue;}
   const o=current.offer,tr=current.language==="tr";
   const subject=tr?"Şahin — güncel fırsat":"Sahin — aktuelles Angebot",price=new Intl.NumberFormat(tr?"tr-TR":"de-DE",{style:"currency",currency:"EUR"}).format(o.priceCents/100);
   const text=o.name+" · "+price+" (−"+o.percent+"%)\n"+(tr?"Ürün tarihi: ":"Produktdatum: ")+o.expiryDate+"\n"+c.publicOrigin+"/customer?"+new URLSearchParams({store:current.storeId,lang:current.language})+"\n"+(tr?"Abonelikten çık: ":"Abmelden: ")+link(c,contact,"unsubscribe");
   let accepted=false;try{accepted=await send(c,{to:contact.email,subject,text,id:current.id});}catch{}
   recordNotificationResult(db,{id:job.id,claimToken:job.claimToken,at:new Date().toISOString(),accepted});
   }
  }catch{console.error("EMAIL_WORKER_FAILED");}finally{busy=false;}
 };
 const timer=setInterval(tick,15000);timer.unref();void tick();return ()=>{stopped=true;clearInterval(timer);};
}
