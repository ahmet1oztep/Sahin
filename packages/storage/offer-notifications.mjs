// Claim and validate before delivery. Provider must use id as idempotency key.
import { createHash,randomUUID } from "node:crypto";
import { transaction,requireClock } from "./db-helpers.mjs";
import { publicOffers } from "./public-offers.mjs";
const leaseMs=60000;
export function queueOfferNotifications(db,{storeId,at}){
 return transaction(db,()=>{
  requireClock(at);
  const offers=publicOffers(db,{storeId,at}).offers,active=new Map(offers.map(o=>[o.id,o]));
  const subs=db.prepare("SELECT * FROM offer_subscriptions WHERE store_id=? AND active=1").all(storeId);
  const byId=new Map(subs.map(s=>[s.id,s]));
  const pending=db.prepare("SELECT n.* FROM offer_notifications n JOIN offer_subscriptions s ON s.id=n.subscription_id WHERE s.store_id=? AND n.state='pending'").all(storeId);
  for(const n of pending){
   if(active.get(n.campaign_id)?.priceCents!==n.price_cents||byId.get(n.subscription_id)?.consent_revision!==n.consent_revision)
    db.prepare("UPDATE offer_notifications SET state='cancelled' WHERE id=?").run(n.id);
  }
  let added=0;
  const insert=db.prepare("INSERT INTO offer_notifications(id,subscription_id,consent_revision,campaign_id,price_cents,created_at,state,next_at) VALUES(?,?,?,?,?,?,'pending',?) ON CONFLICT DO UPDATE SET state='pending',next_at=excluded.next_at WHERE offer_notifications.state='cancelled' AND offer_notifications.attempts=0 AND offer_notifications.claim_token IS NULL");
  for(const sub of subs)for(const o of offers){
   const id=createHash("sha256").update(JSON.stringify([sub.id,sub.consent_revision,o.id,o.priceCents])).digest("hex");
   const r=insert.run(id,sub.id,sub.consent_revision,o.id,o.priceCents,at,at);
   added+=r.changes;
  }
  return {added};
 });
}
function currentOffer(db,n,at,cache){
 if(n.active!==1||n.current_consent!==n.consent_revision)return null;
 if(!cache.has(n.store_id))cache.set(n.store_id,new Map(publicOffers(db,{storeId:n.store_id,at}).offers.map(o=>[o.id,o])));
 const o=cache.get(n.store_id).get(n.campaign_id);
 return o?.priceCents===n.price_cents?o:null;
}
const join="SELECT n.*,s.store_id,s.language,s.active,s.consent_revision current_consent FROM offer_notifications n JOIN offer_subscriptions s ON s.id=n.subscription_id ";
function payload(n,o,token){
 return {id:n.id,claimToken:token,subscriptionId:n.subscription_id,consentRevision:n.consent_revision,storeId:n.store_id,language:n.language,offer:{id:o.id,name:n.language==="tr"?o.nameTr:o.nameDe,priceCents:o.priceCents,percent:o.percent,expiryDate:o.expiryDate}};
}
export function nextOfferNotification(db,{at}){
 return transaction(db,()=>{
  requireClock(at);
  const due=db.prepare(join+"WHERE n.state='pending' AND julianday(n.next_at)<=julianday(?) AND (n.lease_until IS NULL OR julianday(n.lease_until)<=julianday(?)) ORDER BY n.created_at,n.id LIMIT 100").all(at,at);
  const cache=new Map();
  for(const n of due){
   const o=currentOffer(db,n,at,cache);
   if(!o){db.prepare("UPDATE offer_notifications SET state='cancelled' WHERE id=?").run(n.id);continue;}
   const token=randomUUID(),until=new Date(Date.parse(at)+leaseMs).toISOString();
   db.prepare("UPDATE offer_notifications SET claim_token=?,lease_until=?,attempts=attempts+1 WHERE id=?").run(token,until,n.id);
   return payload(n,o,token);
  }
  return null;
 });
}
export function validateNotificationClaim(db,{id,claimToken,at}){
 return transaction(db,()=>{
  requireClock(at);
  const n=db.prepare(join+"WHERE n.id=?").get(id);
  if(!n||n.state!=="pending"||n.claim_token!==claimToken||Date.parse(n.lease_until)<=Date.parse(at))return null;
  const o=currentOffer(db,n,at,new Map());
  if(!o){db.prepare("UPDATE offer_notifications SET state='cancelled' WHERE id=?").run(id);return null;}
  return payload(n,o,claimToken);
 });
}
export function recordNotificationResult(db,{id,claimToken,at,accepted}){
 return transaction(db,()=>{
  requireClock(at);
  if(typeof accepted!=="boolean"||typeof claimToken!=="string")throw Error("INVALID_RESULT");
  const n=db.prepare("SELECT * FROM offer_notifications WHERE id=?").get(id);
  if(!n||n.claim_token!==claimToken)return {state:"stale"};
  if(n.state==="sent")return {state:"sent"};
  if(n.state==="cancelled"&&!accepted)return {state:"cancelled"};
  const next=new Date(Date.parse(at)+Math.min(300000,10000*2**Math.min(Math.max(0,n.attempts-1),5))).toISOString();
  db.prepare("UPDATE offer_notifications SET state=?,next_at=?,lease_until=NULL,claim_token=? WHERE id=?").run(accepted?"sent":"pending",next,accepted?claimToken:null,id);
  return {state:accepted?"sent":"pending"};
 });
}
