// Only trusted consent/identity host may call these functions.
import { transaction,requireClock } from "./db-helpers.mjs";
const idOk=x=>typeof x==="string"&&/^[A-Za-z0-9._-]{1,100}$/.test(x);
export function setOfferSubscription(db,r){
 return transaction(db,()=>{
  requireClock(r.at);
  if(!idOk(r.id)||!["de","tr"].includes(r.language)||typeof r.active!=="boolean"||r.active&&r.verifiedOptIn!==true)throw Error("VERIFIED_CONSENT_REQUIRED");
  if(!db.prepare("SELECT id FROM central_stores WHERE id=? AND active=1").get(r.storeId))throw Error("UNKNOWN_STORE");
  const old=db.prepare("SELECT * FROM offer_subscriptions WHERE id=?").get(r.id);
  if(old&&(old.store_id!==r.storeId||Date.parse(r.at)<Date.parse(old.updated_at)))throw Error("SUBSCRIPTION_CONFLICT");
  if(old&&old.active===Number(r.active)&&old.language===r.language){
   db.prepare("UPDATE offer_subscriptions SET updated_at=? WHERE id=?").run(r.at,r.id);
   return {revision:old.consent_revision,replayed:true};
  }
  if(old&&Date.parse(r.at)===Date.parse(old.updated_at))throw Error("SUBSCRIPTION_CONFLICT");
  const revision=old&&old.active===Number(r.active)?old.consent_revision:(old?.consent_revision??0)+1;
  db.prepare("INSERT INTO offer_subscriptions VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET language=excluded.language,active=excluded.active,consent_revision=excluded.consent_revision,updated_at=excluded.updated_at").run(r.id,r.storeId,r.language,Number(r.active),revision,r.at);
  if(!r.active||old&&old.consent_revision!==revision)db.prepare("UPDATE offer_notifications SET state='cancelled' WHERE subscription_id=? AND state='pending'").run(r.id);
  return {revision,replayed:false};
 });
}
