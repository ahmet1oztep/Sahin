// Explicit, narrow reconciliation: a confirmed single-line sale already in a count adjustment.
import { transaction,actorFromDb,requireClock,writeAudit,outbox } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
import { resolveProduct } from "../domain/pos.mjs";
import { markBatchUncertain } from "./pos-integrity.mjs";
export function settleCountedSale(db,r){
 return transaction(db,()=>{
  requireClock(r.at);
  if(typeof r.id!=="string"||!/^[A-Za-z0-9._-]{1,64}$/.test(r.id)||r.confirmedIncluded!==true||!Number.isSafeInteger(r.expectedRevision)||r.expectedRevision<0)throw Error("EXPLICIT_CONFIRMATION_REQUIRED");
  const p=db.prepare("SELECT * FROM pos_events WHERE id=?").get(r.eventId);
  if(!p)throw Error("POS_EVENT_NOT_FOUND");
  const actor=actorFromDb(db,r.actorId);requirePermission(actor,"sale.reconcile",p.store_id);requirePermission(actor,"stock.adjust",p.store_id);
  const prior=db.prepare("SELECT * FROM pos_count_settlements WHERE id=?").get(r.id);
  if(prior){
   if(prior.event_id!==p.id||prior.count_id!==r.countId||prior.revision!==r.expectedRevision+1)throw Error("IDEMPOTENCY_CONFLICT");
   return {status:"reconciled",replayed:true};
  }
  const current=db.prepare("SELECT * FROM pos_current_results WHERE event_id=?").get(p.id);
  if(current.status!=="review"||current.revision!==r.expectedRevision)throw Error("STALE_OR_RESOLVED");
  const payload=JSON.parse(p.payload_json);
  if(p.kind!=="sale"||payload.lines.length!==1)throw Error("MANUAL_MULTI_LINE_RECONCILIATION_REQUIRED");
  const line=payload.lines[0],resolved=resolveProduct(line,db.prepare("SELECT id,gtin,internal_code FROM products").all());
  const c=db.prepare("SELECT c.*,l.store_id,l.product_id,l.lot_code,l.date_kind,l.expiry_date,d.decision,d.at_utc,e.delta FROM stock_counts c JOIN lots l ON l.id=c.lot_id JOIN count_decisions d ON d.count_id=c.id JOIN stock_events e ON e.id=d.event_id WHERE c.id=?").get(r.countId);
  if(!c||!resolved.batchCode||c.store_id!==p.store_id||c.product_id!==resolved.product.id||c.lot_code!==resolved.batchCode||c.decision!=="approved"||c.delta!==-line.quantity||Date.parse(c.counted_at)<Date.parse(p.occurred_at)||Date.parse(c.at_utc)>Date.parse(r.at)||resolved.dateRaw&&(c.expiry_date?.slice(2).replaceAll("-","")!==resolved.dateRaw||c.date_kind!==resolved.dateKind))throw Error("COUNT_EVIDENCE_MISMATCH");
  db.prepare("INSERT INTO pos_count_settlements VALUES(?,?,?,?,?,?)").run(r.id,p.id,c.id,actor.id,r.at,current.revision+1);
  markBatchUncertain(db,p.store_id,c.product_id);
  writeAudit(db,auditEvent({id:"pos-settlement:"+r.id,actor,action:"sale.reconcile",storeId:p.store_id,targetId:p.id,at:r.at,before:{status:"review"},after:{status:"reconciled",quantity:line.quantity,reasonCode:"already_in_count"},correlationId:c.id}));
  outbox(db,{id:"pos-settlement:"+r.id,storeId:p.store_id,type:"pos.reconciled",targetId:p.id,payload:{eventId:p.id,countId:c.id,stockDelta:0},at:r.at});
  return {status:"reconciled",replayed:false};
 });
}
