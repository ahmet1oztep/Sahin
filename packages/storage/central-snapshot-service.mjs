// Central receiver. Trusted host maps authenticated sender to store and loads its secret.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { transaction } from "./db-helpers.mjs";
import { authenticateSnapshot } from "../integration/snapshot-signature.mjs";
import { validateSnapshot,utcMillis } from "../integration/snapshot-validation.mjs";
export function loadCentralSchema(db){for(const file of ["central-schema.sql","central-catalog-schema.sql","central-notification-schema.sql"])db.exec(readFileSync(new URL(file,import.meta.url),"utf8"));}
export function acceptStockSnapshot(db,{json,signature},{storeId,key,receivedAt}){
 authenticateSnapshot(json,signature,key);
 const parsed=JSON.parse(json);
 return transaction(db,()=>{
  const store=db.prepare("SELECT * FROM central_stores WHERE id=? AND active=1").get(storeId);
  if(!store)throw Error("CENTRAL_STORE_NOT_AUTHORIZED");
  const s=validateSnapshot(parsed,{storeId,timezone:store.timezone,receivedAt});
  const digest=createHash("sha256").update(json).digest("hex");
  const prior=db.prepare("SELECT * FROM central_snapshots WHERE store_id=? ORDER BY revision DESC LIMIT 1").get(storeId);
  if(prior&&s.revision<prior.revision)throw Error("STALE_SNAPSHOT");
  if(prior&&s.revision===prior.revision){
   if(prior.digest!==digest)throw Error("SNAPSHOT_CONFLICT");
   return {revision:s.revision,replayed:true};
  }
  if(prior&&utcMillis(s.capturedAt)<utcMillis(prior.captured_at))throw Error("SNAPSHOT_CLOCK_REGRESSION");
  if(s.feed.ready){
   const old=db.prepare("SELECT through_seq FROM central_source_highwater WHERE store_id=? AND source_id=?").get(storeId,s.feed.sourceId);
   if(old&&s.feed.throughSequence<old.through_seq)throw Error("SOURCE_SEQUENCE_REGRESSION");
   db.prepare("INSERT INTO central_source_highwater VALUES(?,?,?) ON CONFLICT(store_id,source_id) DO UPDATE SET through_seq=excluded.through_seq").run(storeId,s.feed.sourceId,s.feed.throughSequence);
  }
  db.prepare("INSERT INTO central_snapshots VALUES(?,?,?,?,?,?)").run(storeId,s.revision,s.capturedAt,receivedAt,digest,json);
  db.prepare("UPDATE central_snapshots SET snapshot_json=NULL WHERE store_id=? AND snapshot_json IS NOT NULL AND revision NOT IN(SELECT revision FROM central_snapshots WHERE store_id=? ORDER BY revision DESC LIMIT 10)").run(storeId,storeId);
  return {revision:s.revision,replayed:false};
 });
}
export function currentStockSnapshot(db,{storeId,at}){
 const now=utcMillis(at);
 const r=db.prepare("SELECT s.snapshot_json,c.timezone FROM central_snapshots s JOIN central_stores c ON c.id=s.store_id WHERE s.store_id=? AND c.active=1 ORDER BY s.revision DESC LIMIT 1").get(storeId);
 if(!r)return {ready:false,reason:"no_snapshot",snapshot:null};
 const s=JSON.parse(r.snapshot_json);
 if(!s.publicationReady||utcMillis(s.capturedAt)>now||utcMillis(s.validUntil)<=now)return {ready:false,reason:"not_ready_or_expired",snapshot:null};
 const today=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:r.timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(now)).map(p=>[p.type,p.value]));
 if(s.businessDate!==today.year+"-"+today.month+"-"+today.day)return {ready:false,reason:"business_day_changed",snapshot:null};
 return {ready:true,reason:null,snapshot:s};
}
