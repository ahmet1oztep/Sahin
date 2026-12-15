// Atomic POS movement application, shared by ingestion and manager retry.
import { randomUUID } from "node:crypto";
import { businessDay } from "./db-helpers.mjs";
import { indexPosProducts,resolveProduct,allocateSale,PosReview } from "../domain/pos.mjs";
import { requireNoCountOverlap } from "./pos-count-guard.mjs";
import { markBatchUncertain } from "./pos-integrity.mjs";
import { adjustLocation,unallocated } from "./locations.mjs";
function sale(db,ctx,lines){
 const products=indexPosProducts(db.prepare("SELECT id,gtin,internal_code FROM products").all());
 for(const line of lines){
  const {product,batchCode,dateRaw,dateKind}=resolveProduct(line,products);
  const lots=db.prepare("SELECT * FROM stock_lot_snapshot WHERE store_id=? AND product_id=? AND qty>0").all(ctx.storeId,product.id).map(l=>({...l,unallocated:unallocated(db,l),shelves:db.prepare("SELECT a.location_code,a.qty FROM lot_locations a JOIN store_locations s ON s.store_id=? AND s.code=a.location_code WHERE a.lot_id=? AND s.kind='shelf' AND s.active=1 AND a.qty>0 ORDER BY a.location_code").all(ctx.storeId,l.id)}));
  const plan=allocateSale({lots,quantity:line.quantity,batchCode,dateRaw,dateKind,asOf:ctx.asOf,mode:ctx.mode});
  if(plan.some(p=>p.basis==="estimated"))markBatchUncertain(db,ctx.storeId,product.id);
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
  const base="SELECT a.*,l.lot_code,p.store_id,p.source_id,p.occurred_at FROM pos_allocations a JOIN lots l ON l.id=a.lot_id JOIN pos_events p ON p.id=a.event_id ";
  const allocations=line.allocationId?db.prepare(base+"WHERE a.id=?").all(line.allocationId):db.prepare(base+"WHERE p.store_id=? AND p.source_id=? AND p.external_id=? AND a.line_ref=? AND l.lot_code=? ORDER BY a.id").all(ctx.storeId,ctx.sourceId,line.originalExternalId,line.originalLineRef,line.batchCode);
  if(!allocations.length||allocations.some(a=>a.store_id!==ctx.storeId||a.source_id!==ctx.sourceId||a.lot_basis!=="confirmed"||a.lot_code!==line.batchCode)||new Set(allocations.map(a=>a.lot_id)).size!==1)throw new PosReview("return_batch_review");
  if(allocations.some(a=>Date.parse(a.occurred_at)>Date.parse(ctx.occurredAt)))throw new PosReview("return_before_sale");
  let left=line.quantity;
  for(const a of allocations){
   const returned=db.prepare("SELECT COALESCE(SUM(qty),0) n FROM pos_returns WHERE allocation_id=?").get(a.id).n;
   const quantity=Math.min(left,a.qty-returned);
   if(quantity<=0)continue;
   const id=randomUUID(),movement="pos:"+id,hold="return:"+id;
   db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta,created_at) VALUES(?,?,'RETURN',?,?)").run(movement,a.lot_id,quantity,ctx.at);
   db.prepare("INSERT INTO stock_holds VALUES(?,?,?,?,?,?)").run(hold,a.lot_id,quantity,"customer_return",ctx.actor.id,ctx.at);
   db.prepare("INSERT INTO pos_returns VALUES(?,?,?,?,?,?)").run(id,ctx.id,a.id,quantity,movement,hold);
   left-=quantity;if(!left)break;
  }
  if(left)throw new PosReview("return_exceeds_sale");
 }
}

export function applyPosMovements(db,{ctx,payload,timezone}){
 let status="posted",reason=null;
 db.exec("SAVEPOINT pos_apply");
 try{
  if(Date.parse(payload.occurredAt)>Date.parse(ctx.at)||businessDay(payload.occurredAt,timezone)!==ctx.asOf)throw new PosReview("event_time_review");
  requireNoCountOverlap(db,{storeId:ctx.storeId,occurredAt:payload.occurredAt,at:ctx.at});
   if(payload.kind==="sale")sale(db,ctx,payload.lines);else returns(db,{...ctx,occurredAt:payload.occurredAt},payload.lines);
  db.exec("RELEASE pos_apply");
 }catch(e){
  db.exec("ROLLBACK TO pos_apply; RELEASE pos_apply");
  if(!(e instanceof PosReview))throw e;
  status="review";reason=e.code;
 }
 return {status,reason};
}
