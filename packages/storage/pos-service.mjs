// Trusted local POS adapter. Finalized external receipts only; no card/customer data.
import { createHash,randomUUID } from "node:crypto";
import { transaction,actorFromDb,requireClock,businessDay,writeAudit,outbox } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
import { normalizePosEvent,resolveProduct,allocateSale,PosReview } from "../domain/pos.mjs";
import { adjustLocation,unallocated } from "./locations.mjs";

function sale(db,ctx,lines){
 const products=db.prepare("SELECT id,gtin,internal_code FROM products").all();
 for(const line of lines){
  const {product,batchCode,dateRaw,dateKind}=resolveProduct(line,products);
  const lots=db.prepare("SELECT * FROM stock_lot_snapshot WHERE store_id=? AND product_id=? AND qty>0").all(ctx.storeId,product.id).map(l=>({...l,unallocated:unallocated(db,l),shelves:db.prepare("SELECT a.location_code,a.qty FROM lot_locations a JOIN store_locations s ON s.store_id=? AND s.code=a.location_code WHERE a.lot_id=? AND s.kind='shelf' AND s.active=1 AND a.qty>0 ORDER BY a.location_code").all(ctx.storeId,l.id)}));
  const plan=allocateSale({lots,quantity:line.quantity,batchCode,dateRaw,dateKind,asOf:ctx.asOf,mode:ctx.mode});
  for(const p of plan){
   const id=randomUUID(),movement="pos:"+id;
   adjustLocation(db,p.lotId,p.location,-p.quantity);
   db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta,created_at) VALUES(?,?,'SALE',?,?)").run(movement,p.lotId,-p.quantity,ctx.at);
   db.prepare("INSERT INTO pos_allocations VALUES(?,?,?,?,?,?,?,?)").run(id,ctx.id,line.lineRef,p.lotId,p.quantity,p.location,p.basis,movement);
  }
 }
}
function returns(db,ctx,lines){
 for(const line of lines){
  const a=db.prepare("SELECT a.*,l.lot_code,p.store_id,p.source_id FROM pos_allocations a JOIN lots l ON l.id=a.lot_id JOIN pos_events p ON p.id=a.event_id WHERE a.id=?").get(line.allocationId);
  if(!a||a.store_id!==ctx.storeId||a.source_id!==ctx.sourceId||a.lot_basis!=="confirmed"||a.lot_code!==line.batchCode)throw new PosReview("return_batch_review");
  const returned=db.prepare("SELECT COALESCE(SUM(qty),0) n FROM pos_returns WHERE allocation_id=?").get(a.id).n;
  if(returned+line.quantity>a.qty)throw new PosReview("return_exceeds_sale");
  const id=randomUUID(),movement="pos:"+id,hold="return:"+id;
  db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta,created_at) VALUES(?,?,'RETURN',?,?)").run(movement,a.lot_id,line.quantity,ctx.at);
  db.prepare("INSERT INTO stock_holds VALUES(?,?,?,?,?,?)").run(hold,a.lot_id,line.quantity,"customer_return",ctx.actor.id,ctx.at);
  db.prepare("INSERT INTO pos_returns VALUES(?,?,?,?,?,?)").run(id,ctx.id,a.id,line.quantity,movement,hold);
 }
}
export function ingestPosEvent(db,r){
 return transaction(db,()=>{
  requireClock(r.at);requireClock(r.occurredAt);
  const actor=actorFromDb(db,r.actorId);requirePermission(actor,"sale.record",r.storeId);
  const config=db.prepare("SELECT p.*,s.timezone FROM pos_sources p JOIN stores s ON s.id=p.store_id WHERE p.store_id=?").get(r.storeId);
  if(!config||config.active!==1||config.source_id!==r.sourceId)throw Error("POS_SOURCE_NOT_AUTHORIZED");
  const lines=normalizePosEvent(r);
  const payload={kind:r.kind,occurredAt:r.occurredAt,lines};
  const hash=createHash("sha256").update(JSON.stringify(payload)).digest("hex");
  const previous=db.prepare("SELECT e.id,e.request_hash,r.status,r.reason_code FROM pos_events e JOIN pos_results r ON r.event_id=e.id WHERE e.store_id=? AND e.source_id=? AND e.external_id=?").get(r.storeId,r.sourceId,r.externalId);
  if(previous){if(previous.request_hash!==hash)throw Error("POS_EVENT_CONFLICT");return {eventId:previous.id,status:previous.status,reason:previous.reason_code,replayed:true};}
  const id=randomUUID(),asOf=businessDay(r.at,config.timezone);
  db.prepare("INSERT INTO pos_events VALUES(?,?,?,?,?,?,?,?,?,?)").run(id,r.storeId,r.sourceId,r.externalId,r.kind,r.occurredAt,r.at,actor.id,hash,JSON.stringify(payload));
  let status="posted",reason=null;
  db.exec("SAVEPOINT pos_apply");
  try{
   if(Date.parse(r.occurredAt)>Date.parse(r.at)||businessDay(r.occurredAt,config.timezone)!==asOf)throw new PosReview("event_time_review");
   const ctx={id,storeId:r.storeId,sourceId:r.sourceId,actor,at:r.at,asOf,mode:config.allocation_mode};
   if(r.kind==="sale")sale(db,ctx,lines);else returns(db,ctx,lines);
   db.exec("RELEASE pos_apply");
  }catch(e){
   db.exec("ROLLBACK TO pos_apply; RELEASE pos_apply");
   if(!(e instanceof PosReview))throw e;
   status="review";reason=e.code;
  }
  db.prepare("INSERT INTO pos_results VALUES(?,?,?,?)").run(id,status,reason,r.at);
  writeAudit(db,auditEvent({id:"pos:"+id,actor,action:"sale.record",storeId:r.storeId,targetId:id,at:r.at,after:{status,reasonCode:reason},correlationId:id}));
  outbox(db,{id:"pos:"+id,storeId:r.storeId,type:status==="posted"?"pos."+r.kind:"pos.review",targetId:id,payload:{eventId:id,status,reason},at:r.at});
  return {eventId:id,status,reason,replayed:false};
 });
}
export function posReviewQueue(db,{actorId,storeId}){
 requirePermission(actorFromDb(db,actorId),"incident.read",storeId);
 return db.prepare("SELECT e.id,e.external_id,e.kind,e.occurred_at,e.payload_json,r.reason_code FROM pos_events e JOIN pos_results r ON r.event_id=e.id WHERE e.store_id=? AND r.status='review' ORDER BY e.received_at").all(storeId).map(e=>({...e,payload:JSON.parse(e.payload_json)}));
}
