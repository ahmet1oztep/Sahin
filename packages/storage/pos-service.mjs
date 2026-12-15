// Trusted local POS adapter. Finalized external receipts only; no card/customer data.
import { createHash,randomUUID } from "node:crypto";
import { transaction,actorFromDb,requireClock,businessDay,writeAudit,outbox } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
import { normalizePosEvent } from "../domain/pos.mjs";
import { applyPosMovements } from "./pos-movements.mjs";

export function ingestPosEvent(db,r,{registerPayment,requirePosted=false}={}){
 return transaction(db,()=>{
  requireClock(r.at);requireClock(r.occurredAt);
  const actor=actorFromDb(db,r.actorId);requirePermission(actor,"sale.record",r.storeId);
  const config=db.prepare("SELECT p.*,s.timezone FROM pos_sources p JOIN stores s ON s.id=p.store_id WHERE p.store_id=?").get(r.storeId);
  if(!config||config.active!==1||config.source_id!==r.sourceId)throw Error("POS_SOURCE_NOT_AUTHORIZED");
  const lines=normalizePosEvent(r);
  const sequence=r.sequence??null;
  if(sequence!==null&&(!Number.isSafeInteger(sequence)||sequence<1))throw Error("INVALID_SEQUENCE");
  const payload={kind:r.kind,occurredAt:r.occurredAt,lines,sequence,...(registerPayment?{registerPayment}:{})};
  const hash=createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  const previous=db.prepare("SELECT e.id,e.request_hash,r.status,r.reason_code FROM pos_events e JOIN pos_current_results r ON r.event_id=e.id WHERE e.store_id=? AND e.source_id=? AND e.external_id=?").get(r.storeId,r.sourceId,r.externalId);
  if(previous){if(previous.request_hash!==hash)throw Error("POS_EVENT_CONFLICT");return {eventId:previous.id,status:previous.status,reason:previous.reason_code,replayed:true};}
  const id=randomUUID(),asOf=businessDay(r.at,config.timezone);
  db.prepare("INSERT INTO pos_events VALUES(?,?,?,?,?,?,?,?,?,?)").run(id,r.storeId,r.sourceId,r.externalId,r.kind,r.occurredAt,r.at,actor.id,hash,JSON.stringify(payload));
  if(sequence!==null)db.prepare("INSERT INTO pos_sequence VALUES(?,?,?,?)").run(id,r.storeId,r.sourceId,sequence);
  const ctx={id,storeId:r.storeId,sourceId:r.sourceId,actor,at:r.at,asOf,mode:config.allocation_mode};
  const {status,reason}=applyPosMovements(db,{ctx,payload,timezone:config.timezone});
  if(requirePosted&&status!=="posted")throw Error("REGISTER_STOCK_UNAVAILABLE");
  db.prepare("INSERT INTO pos_results VALUES(?,?,?,?)").run(id,status,reason,r.at);
  writeAudit(db,auditEvent({id:"pos:"+id,actor,action:"sale.record",storeId:r.storeId,targetId:id,at:r.at,after:{status,reasonCode:reason},correlationId:id}));
  outbox(db,{id:"pos:"+id,storeId:r.storeId,type:status==="posted"?"pos."+r.kind:"pos.review",targetId:id,payload:{eventId:id,status,reason},at:r.at});
  return {eventId:id,status,reason,replayed:false};
 });
}
export function posReviewQueue(db,{actorId,storeId}){
 requirePermission(actorFromDb(db,actorId),"incident.read",storeId);
 return db.prepare("SELECT e.id,e.external_id,e.kind,e.occurred_at,e.payload_json,r.reason_code,r.revision FROM pos_events e JOIN pos_current_results r ON r.event_id=e.id WHERE e.store_id=? AND r.status='review' ORDER BY e.received_at").all(storeId).map(e=>({...e,payload:JSON.parse(e.payload_json)}));
}
