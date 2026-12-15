// Derive live tasks; do not mark stock safe merely by checking a box.
import { createHash } from "node:crypto";
import { transaction,readSnapshot,actorFromDb,requireClock,businessDay } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { buildWarehouseTasks } from "../domain/warehouse-tasks.mjs";
function tasksFor(db,{actorId,storeId,at}){
 requireClock(at);
 const actor=actorFromDb(db,actorId);requirePermission(actor,"task.read",storeId);
 const store=db.prepare("SELECT timezone FROM stores WHERE id=?").get(storeId);
 if(!store)throw Error("STORE_NOT_FOUND");
 const asOf=businessDay(at,store.timezone);
 const lots=db.prepare("SELECT l.*,COALESCE(a.qty,0) allocated FROM stock_lot_snapshot l LEFT JOIN (SELECT lot_id,SUM(qty) qty FROM lot_locations GROUP BY lot_id) a ON a.lot_id=l.id WHERE l.store_id=? AND l.qty>0").all(storeId).map(l=>({id:l.id,version:l.version,qty:l.qty,heldQty:l.held_qty,dateKind:l.date_kind,expiryDate:l.expiry_date,unallocated:l.qty-l.held_qty-l.allocated}));
 const receipts=db.prepare("SELECT r.id,COUNT(*) pending FROM receipts r JOIN receipt_lines l ON l.receipt_id=r.id WHERE r.store_id=? AND r.status IN('draft','review') AND l.status NOT IN('accepted','rejected') GROUP BY r.id").all(storeId);
 const unclosed=db.prepare("SELECT r.id,0 pending FROM receipts r WHERE r.store_id=? AND r.status IN('draft','review') AND NOT EXISTS(SELECT 1 FROM receipt_lines l WHERE l.receipt_id=r.id AND l.status NOT IN('accepted','rejected'))").all(storeId);
 const shortages=db.prepare("SELECT s.line_id,s.remaining_qty FROM open_receipt_shortages s JOIN receipt_lines l ON l.id=s.line_id JOIN receipts r ON r.id=l.receipt_id WHERE r.store_id=? AND s.remaining_qty>0").all(storeId);
 const counts=db.prepare("SELECT c.id,c.physical_qty,c.recorded_qty FROM stock_counts c JOIN count_evidence e ON e.count_id=c.id JOIN lots l ON l.id=c.lot_id LEFT JOIN count_decisions d ON d.count_id=c.id WHERE l.store_id=? AND d.count_id IS NULL").all(storeId);
 // Load targets and their allocations in two set queries, not one query per target.
 const targets=db.prepare("SELECT t.product_id,t.location_code,t.min_qty,t.target_qty FROM shelf_targets t JOIN store_locations l ON l.store_id=t.store_id AND l.code=t.location_code WHERE t.store_id=? AND l.active=1 AND l.kind='shelf'").all(storeId);
 const byTarget=new Map(targets.map(t=>[JSON.stringify([t.product_id,t.location_code]),{...t,rows:[]}]));
 if(targets.length){
  const allocations=db.prepare("SELECT t.location_code target_location,l.*,a.qty allocated,s.kind FROM shelf_targets t JOIN store_locations target ON target.store_id=t.store_id AND target.code=t.location_code JOIN stock_lot_snapshot l ON l.store_id=t.store_id AND l.product_id=t.product_id JOIN lot_locations a ON a.lot_id=l.id JOIN store_locations s ON s.store_id=l.store_id AND s.code=a.location_code WHERE t.store_id=? AND target.active=1 AND target.kind='shelf' AND (s.kind='warehouse' OR a.location_code=t.location_code)").all(storeId);
  for(const row of allocations)byTarget.get(JSON.stringify([row.product_id,row.target_location])).rows.push(row);
 }
 const replenishments=[...byTarget.values()];
 const acknowledged=new Set(db.prepare("SELECT task_key,revision FROM warehouse_task_acknowledgements WHERE store_id=? AND business_date=? AND actor_id=?").all(storeId,asOf,actorId).map(r=>r.task_key+":"+r.revision));
 const tasks=buildWarehouseTasks({lots,receipts:[...receipts,...unclosed],shortages,counts,replenishments,asOf}).map(t=>{const revision=createHash("sha256").update(JSON.stringify(t)).digest("hex");return {...t,revision,acknowledged:acknowledged.has(t.key+":"+revision)};});
 return {asOf,tasks};
}
export function dailyTasks(db,request){
 // A consistent read snapshot prevents discrepancies across multiple queries.
 return readSnapshot(db,()=>tasksFor(db,request));
}
export function acknowledgeTask(db,request){
 return transaction(db,()=>{
  const {storeId,actorId,at,taskKey}=request;
  requirePermission(actorFromDb(db,actorId),"stock.count",storeId);
  const {asOf,tasks}=tasksFor(db,request);
  const task=tasks.find(t=>t.key===taskKey);if(!task||request.revision!==task.revision)throw Error("TASK_NOT_CURRENT");
  const r=db.prepare("INSERT INTO warehouse_task_acknowledgements VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING").run(storeId,asOf,taskKey,actorId,at,task.revision);
  return {acknowledged:true,replayed:r.changes===0};
 });
}
