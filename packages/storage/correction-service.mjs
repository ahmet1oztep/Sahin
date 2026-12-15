// Explicit correction of a previous stock event; no destructive edits.
import { createHash } from "node:crypto";
import { transaction,actorFromDb,requireClock,writeAudit,outbox } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
import { unallocated,heldQty } from "./locations.mjs";
export function reverseEntry(db,r){
 return transaction(db,()=>{
  requireClock(r.at);
  if(typeof r.id!=="string"||!/^[A-Za-z0-9._-]{1,64}$/.test(r.id)||!Number.isSafeInteger(r.quantity)||r.quantity<=0||r.reasonCode!=="entry_error")throw Error("INVALID_CORRECTION");
  const original=db.prepare("SELECT e.*,l.store_id,l.qty,l.version FROM stock_events e JOIN lots l ON l.id=e.lot_id WHERE e.id=?").get(r.originalEventId);
  if(!original)throw Error("EVENT_NOT_FOUND");
  const actor=actorFromDb(db,r.actorId);requirePermission(actor,"stock.adjust",original.store_id);
  const hash=createHash("sha256").update(JSON.stringify([r.originalEventId,r.quantity,r.expectedVersion,r.reasonCode])).digest("hex");
  const prior=db.prepare("SELECT * FROM correction_commands WHERE id=?").get(r.id);
  if(prior){if(prior.request_hash!==hash)throw Error("IDEMPOTENCY_CONFLICT");return {eventId:prior.event_id,replayed:true};}
  // Receipt/sale/disposal reversal also affects their own document and is a separate workflow.
  if(original.kind!=="ADJUSTMENT"||db.prepare("SELECT event_id FROM stock_corrections WHERE event_id=?").get(original.id))throw Error("SOURCE_WORKFLOW_REQUIRED");
  if(original.version!==r.expectedVersion)throw Error("STALE_VERSION");
  if(unallocated(db,{id:original.lot_id,qty:original.qty})!==original.qty||heldQty(db,original.lot_id)!==0)throw Error("COUNT_BY_LOCATION_REQUIRED");
  const previous=db.prepare("SELECT COALESCE(SUM(ABS(e.delta)),0) n FROM stock_corrections c JOIN stock_events e ON e.id=c.event_id WHERE c.original_event_id=?").get(original.id).n;
  if(previous+r.quantity>Math.abs(original.delta))throw Error("CORRECTION_EXCEEDS_EVENT");
  const delta=-Math.sign(original.delta)*r.quantity,eventId="correction:"+r.id;
  db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta,created_at) VALUES(?,?,'ADJUSTMENT',?,?)").run(eventId,original.lot_id,delta,r.at);
  if(delta>0)db.prepare("DELETE FROM lot_costs WHERE lot_id=?").run(original.lot_id);
  db.prepare("INSERT INTO stock_corrections VALUES(?,?,?,?)").run(eventId,original.id,actor.id,r.reasonCode);
  db.prepare("INSERT INTO correction_commands VALUES(?,?,?,?)").run(r.id,original.lot_id,hash,eventId);
  writeAudit(db,auditEvent({id:"audit:"+eventId,actor,action:"stock.adjust",storeId:original.store_id,targetId:original.lot_id,at:r.at,before:{quantity:original.qty},after:{quantity:original.qty+delta,reasonCode:r.reasonCode},correlationId:r.id}));
  outbox(db,{id:eventId,storeId:original.store_id,type:"stock.corrected",targetId:original.lot_id,payload:{eventId,originalEventId:original.id,delta},at:r.at});
  return {eventId,replayed:false};
 });
}
