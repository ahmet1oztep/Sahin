// Physical count, separate approval and atomic adjustment / Inventur.
import { createHash } from "node:crypto";
import { transaction,actorFromDb,requireClock,writeAudit,outbox } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
import { nonNegativeInteger } from "../core/quantity.mjs";
import { locationQty,unallocated,heldQty,locationExists,adjustLocation } from "./locations.mjs";
const idOk=s=>typeof s==="string"&&/^[A-Za-z0-9._-]{1,64}$/.test(s);
const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex");
function lotById(db,id){
 const lot=db.prepare("SELECT * FROM lots WHERE id=?").get(id);
 if(!lot)throw Error("LOT_NOT_FOUND");
 return lot;
}
function scopeQuantity(db,lot,scope,location){
 if(scope==="location"){
  if(!locationExists(db,lot.store_id,location))throw Error("UNKNOWN_LOCATION");
  return locationQty(db,lot.id,location);
 }
 if(location!==null)throw Error("INVALID_SCOPE");
 if(scope==="unallocated")return unallocated(db,lot);
 if(scope==="held")return heldQty(db,lot.id);
 if(scope==="whole"){
  if(unallocated(db,lot)!==lot.qty||heldQty(db,lot.id)!==0)throw Error("COUNT_BY_LOCATION_REQUIRED");
  return lot.qty;
 }
 throw Error("INVALID_SCOPE");
}
export function recordCount(db,r){
 return transaction(db,()=>{
  requireClock(r.at);
  const lot=lotById(db,r.lotId),actor=actorFromDb(db,r.actorId);
  requirePermission(actor,"stock.count",lot.store_id);
  const scope=r.scope??"whole",location=r.location??null;
  if(!idOk(r.id)||!nonNegativeInteger(r.physical))throw Error("INVALID_COUNT");
  const fingerprint=hash([r.lotId,r.expectedVersion,scope,location,r.physical]);
  const prior=db.prepare("SELECT request_hash FROM count_evidence WHERE count_id=?").get(r.id);
  if(prior){if(prior.request_hash!==fingerprint)throw Error("IDEMPOTENCY_CONFLICT");return {countId:r.id,replayed:true};}
  if(lot.version!==r.expectedVersion)throw Error("STALE_VERSION");
  const recorded=scopeQuantity(db,lot,scope,location);
  db.prepare("INSERT INTO stock_counts VALUES(?,?,?,?,?)").run(r.id,lot.id,r.at,recorded,r.physical);
  db.prepare("INSERT INTO count_evidence VALUES(?,?,?,?,?,?)").run(r.id,lot.version,scope,location,actor.id,fingerprint);
  const old=db.prepare("SELECT c.id FROM stock_counts c JOIN count_evidence e ON e.count_id=c.id LEFT JOIN count_decisions d ON d.count_id=c.id WHERE c.lot_id=? AND e.scope_kind=? AND e.location_code IS ? AND c.id!=? AND d.count_id IS NULL").all(lot.id,scope,location,r.id);
  for(const x of old){db.prepare("INSERT INTO count_decisions VALUES(?,?,?,?,?,NULL)").run(x.id,"superseded",actor.id,r.at,"new_count");writeAudit(db,auditEvent({id:"superseded:"+x.id,actor,action:"stock.count",storeId:lot.store_id,targetId:lot.id,at:r.at,after:{status:"superseded"},correlationId:r.id}));}
  const difference=r.physical-recorded;
  if(!difference)db.prepare("INSERT INTO count_decisions VALUES(?,?,?,?,?,NULL)").run(r.id,"matched",actor.id,r.at,"matched");
  writeAudit(db,auditEvent({id:"count:"+r.id,actor,action:"stock.count",storeId:lot.store_id,targetId:lot.id,at:r.at,before:{quantity:recorded},after:{quantity:r.physical,status:difference?"review":"matched",fromLocation:location},correlationId:r.id}));
  if(difference)outbox(db,{id:"count:"+r.id,storeId:lot.store_id,type:"stock.count_review",targetId:lot.id,payload:{countId:r.id,recorded,physical:r.physical,scope,location},at:r.at});
  return {countId:r.id,difference,status:difference?"review":"matched",replayed:false};
 });
}
export function decideCount(db,r){
 return transaction(db,()=>{
  requireClock(r.at);
  const c=db.prepare("SELECT c.*,e.lot_version,e.scope_kind,e.location_code FROM stock_counts c JOIN count_evidence e ON e.count_id=c.id WHERE c.id=?").get(r.countId);
  if(!c)throw Error("COUNT_NOT_FOUND");
  const lot=lotById(db,c.lot_id),actor=actorFromDb(db,r.actorId);
  requirePermission(actor,"stock.adjust",lot.store_id);
  if(!["approved","rejected"].includes(r.decision)||!(r.decision==="approved"?["count_difference","entry_error"]:["recount_required","entry_error"]).includes(r.reasonCode))throw Error("INVALID_DECISION");
  const prior=db.prepare("SELECT * FROM count_decisions WHERE count_id=?").get(c.id);
  if(prior){if(prior.decision!==r.decision||prior.reason_code!==r.reasonCode)throw Error("DECISION_CONFLICT");return {eventId:prior.event_id,replayed:true};}
  const delta=c.physical_qty-c.recorded_qty;
  let eventId=null;
  if(r.decision==="approved"){
   if(c.scope_kind==="held")throw Error("HOLD_RECONCILIATION_REQUIRED");
   if(!delta||lot.version!==c.lot_version||scopeQuantity(db,lot,c.scope_kind,c.location_code)!==c.recorded_qty)throw Error("RECOUNT_REQUIRED");
   eventId="count:"+c.id;
   if(delta<0&&c.scope_kind==="location")adjustLocation(db,lot.id,c.location_code,delta);
   db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta,created_at) VALUES(?,?,'ADJUSTMENT',?,?)").run(eventId,lot.id,delta,r.at);
   if(delta>0&&c.scope_kind==="location")adjustLocation(db,lot.id,c.location_code,delta);
   if(delta>0)db.prepare("DELETE FROM lot_costs WHERE lot_id=?").run(lot.id);
  }
  db.prepare("INSERT INTO count_decisions VALUES(?,?,?,?,?,?)").run(c.id,r.decision,actor.id,r.at,r.reasonCode,eventId);
  writeAudit(db,auditEvent({id:"count-decision:"+c.id,actor,action:"stock.adjust",storeId:lot.store_id,targetId:lot.id,at:r.at,before:{quantity:lot.qty},after:{quantity:lot.qty+(eventId?delta:0),status:r.decision,reasonCode:r.reasonCode},correlationId:c.id}));
  outbox(db,{id:"count-decision:"+c.id,storeId:lot.store_id,type:"stock.count_decided",targetId:lot.id,payload:{countId:c.id,decision:r.decision,eventId,delta:eventId?delta:0},at:r.at});
  return {eventId,replayed:false};
 });
}
export function countReviewQueue(db,{actorId,storeId}){
 requirePermission(actorFromDb(db,actorId),"stock.adjust",storeId);
 return db.prepare("SELECT c.*,e.scope_kind,e.location_code,e.lot_version,e.counted_by,l.version AS current_version FROM stock_counts c JOIN count_evidence e ON e.count_id=c.id JOIN lots l ON l.id=c.lot_id LEFT JOIN count_decisions d ON d.count_id=c.id WHERE l.store_id=? AND d.count_id IS NULL ORDER BY c.counted_at").all(storeId).map(r=>({...r,stale:r.lot_version!==r.current_version}));
}
