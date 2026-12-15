// Retry the exact external document, never invent or silently discard a sale.
import { transaction,actorFromDb,requireClock,businessDay,writeAudit,outbox } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
import { applyPosMovements } from "./pos-movements.mjs";
export function retryPosReview(db,r){
 return transaction(db,()=>{
  requireClock(r.at);
  if(typeof r.id!=="string"||!/^[A-Za-z0-9._-]{1,64}$/.test(r.id)||!Number.isSafeInteger(r.expectedRevision)||r.expectedRevision<0)throw Error("INVALID_REVIEW");
  const e=db.prepare("SELECT p.*,s.timezone FROM pos_events p JOIN stores s ON s.id=p.store_id WHERE p.id=?").get(r.eventId);
  if(!e)throw Error("POS_EVENT_NOT_FOUND");
  const actor=actorFromDb(db,r.actorId);requirePermission(actor,"sale.reconcile",e.store_id);
  const prior=db.prepare("SELECT * FROM pos_review_attempts WHERE id=?").get(r.id);
  if(prior){
   if(prior.event_id!==e.id||prior.revision!==r.expectedRevision+1)throw Error("IDEMPOTENCY_CONFLICT");
   return {status:prior.status,reason:prior.reason_code,revision:prior.revision,replayed:true};
  }
  const current=db.prepare("SELECT * FROM pos_current_results WHERE event_id=?").get(e.id);
  if(current.status!=="review"||current.revision!==r.expectedRevision)throw Error("STALE_OR_RESOLVED");
  const config=db.prepare("SELECT * FROM pos_sources WHERE store_id=?").get(e.store_id);
  if(!config||config.active!==1||config.source_id!==e.source_id)throw Error("POS_SOURCE_NOT_AUTHORIZED");
  const ctx={id:e.id,storeId:e.store_id,sourceId:e.source_id,actor,at:r.at,asOf:businessDay(r.at,e.timezone),mode:config.allocation_mode};
  const {status,reason}=applyPosMovements(db,{ctx,payload:JSON.parse(e.payload_json),timezone:e.timezone});
  const revision=current.revision+1;
  db.prepare("INSERT INTO pos_review_attempts VALUES(?,?,?,?,?,?,?)").run(r.id,e.id,revision,actor.id,r.at,status,reason);
  writeAudit(db,auditEvent({id:"pos-review:"+r.id,actor,action:"sale.reconcile",storeId:e.store_id,targetId:e.id,at:r.at,before:{status:current.status,reasonCode:current.reason_code},after:{status,reasonCode:reason},correlationId:e.id}));
  outbox(db,{id:"pos-review:"+r.id,storeId:e.store_id,type:status==="posted"?"pos."+e.kind:"pos.review",targetId:e.id,payload:{eventId:e.id,status,reason,revision},at:r.at});
  return {status,reason,revision,replayed:false};
 });
}
