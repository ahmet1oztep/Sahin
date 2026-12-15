// Notification queue uses only currently visible public offers; provider adapter is injected.
import { createHash } from "node:crypto";
import { transaction,requireClock } from "./db-helpers.mjs";
import { publicOffers } from "./public-offers.mjs";
export function queueOfferNotifications(db,{storeId,at}){
 return transaction(db,()=>{
  requireClock(at);
  const offers=publicOffers(db,{storeId,at}).offers;
  const active=new Map(offers.map(o=>[o.id,o]));
  const subscriptions=db.prepare("SELECT * FROM offer_subscriptions WHERE store_id=? AND active=1").all(storeId);
  const pending=db.prepare("SELECT n.* FROM offer_notifications n JOIN offer_subscriptions s ON s.id=n.subscription_id WHERE s.store_id=? AND n.state='pending'").all(storeId);
  for(const n of pending){
   if(active.get(n.campaign_id)?.priceCents!==n.price_cents||!subscriptions.some(s=>s.id===n.subscription_id&&s.consent_revision===n.consent_revision))db.prepare("UPDATE offer_notifications SET state='cancelled' WHERE id=?").run(n.id);
  }
  let added=0;
  for(const sub of subscriptions)for(const o of offers){
   const id=createHash("sha256").update(JSON.stringify([sub.id,sub.consent_revision,o.id,o.priceCents])).digest("hex");
   const r=db.prepare("INSERT INTO offer_notifications(id,subscription_id,consent_revision,campaign_id,price_cents,created_at,state,next_at) VALUES(?,?,?,?,?,?,'pending',?) ON CONFLICT DO NOTHING").run(id,sub.id,sub.consent_revision,o.id,o.priceCents,at,at);
   added+=r.changes;
  }
  return {added};
 });
}
export function nextOfferNotification(db,{at}){
 return transaction(db,()=>{
  requireClock(at);
  const due=db.prepare("SELECT n.*,s.store_id,s.language,s.active,s.consent_revision current_consent FROM offer_notifications n JOIN offer_subscriptions s ON s.id=n.subscription_id WHERE n.state='pending' AND julianday(n.next_at)<=julianday(?) ORDER BY n.created_at,n.id LIMIT 100").all(at);
  for(const n of due){
   const offer=publicOffers(db,{storeId:n.store_id,at}).offers.find(o=>o.id===n.campaign_id&&o.priceCents===n.price_cents);
   if(!offer||n.active!==1||n.current_consent!==n.consent_revision){db.prepare("UPDATE offer_notifications SET state='cancelled' WHERE id=?").run(n.id);continue;}
   return {id:n.id,subscriptionId:n.subscription_id,consentRevision:n.consent_revision,storeId:n.store_id,language:n.language,offer:{id:offer.id,name:n.language==="tr"?offer.nameTr:offer.nameDe,priceCents:offer.priceCents,percent:offer.percent,expiryDate:offer.expiryDate}};
  }
  return null;
 });
}
export function recordNotificationResult(db,{id,at,accepted}){
 return transaction(db,()=>{
  requireClock(at);
  if(typeof accepted!=="boolean")throw Error("INVALID_RESULT");
  const n=db.prepare("SELECT * FROM offer_notifications WHERE id=?").get(id);
  if(!n||n.state!=="pending")return {state:n?.state??"missing"};
  const next=new Date(Date.parse(at)+Math.min(300000,10000*2**Math.min(n.attempts,5))).toISOString();
  db.prepare("UPDATE offer_notifications SET state=?,attempts=attempts+1,next_at=? WHERE id=?").run(accepted?"sent":"pending",next,id);
  return {state:accepted?"sent":"pending"};
 });
}
