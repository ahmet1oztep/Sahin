import { randomUUID } from "node:crypto";
// The runtime calls this tick periodically. No network I/O inside SQLite transactions.
import { exportStockSnapshot } from "./stock-export-service.mjs";
import { transaction,actorFromDb,requireClock } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { signSnapshot } from "../integration/snapshot-signature.mjs";
export function queueStockTransfer(db,r,options={}){
 const e=exportStockSnapshot(db,r,options);
 return transaction(db,()=>{
  const {storeId,revision,businessDate}=e.snapshot;
  const latest=db.prepare("SELECT MAX(revision) n FROM stock_transfers WHERE store_id=?").get(storeId).n;
  if(latest!=null&&latest>revision)throw Error("STALE_EXPORT");
  db.prepare("INSERT INTO stock_transfers VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING").run(storeId,revision,e.json,e.sha256,r.at);
  db.prepare("INSERT INTO stock_transfer_state(store_id,revision,state,next_at) VALUES(?,?,'pending',?) ON CONFLICT DO NOTHING").run(storeId,revision,r.at);
  db.prepare("UPDATE stock_transfer_state SET state='superseded' WHERE store_id=? AND revision<? AND state='pending'").run(storeId,revision);
  // Keep hashes and status for every transfer, but only ten recent full payloads.
  db.prepare("UPDATE stock_transfers SET json=NULL WHERE store_id=? AND json IS NOT NULL AND revision NOT IN(SELECT revision FROM stock_transfers WHERE store_id=? ORDER BY revision DESC LIMIT 10) AND EXISTS(SELECT 1 FROM stock_transfer_state s WHERE s.store_id=stock_transfers.store_id AND s.revision=stock_transfers.revision AND s.state!='pending')").run(storeId,storeId);
  // Latest captured spreadsheet for the business date, even when publication is blocked.
  db.prepare("INSERT INTO daily_stock_exports VALUES(?,?,?,?,?) ON CONFLICT(store_id,business_date) DO UPDATE SET revision=excluded.revision,csv=excluded.csv,created_at=excluded.created_at WHERE excluded.revision>daily_stock_exports.revision").run(storeId,businessDate,revision,e.csv,r.at);
  // Durable latest snapshot per business day, independent of the live delivery queue.
  db.prepare("INSERT INTO daily_workbook_queue(store_id,business_date,revision,snapshot_json) VALUES(?,?,?,?) ON CONFLICT(store_id,business_date) DO UPDATE SET revision=excluded.revision,snapshot_json=excluded.snapshot_json WHERE excluded.revision>daily_workbook_queue.revision").run(storeId,businessDate,revision,e.json);
  return {revision,publicationReady:e.snapshot.publicationReady};
 });
}
export async function deliverLatestStock(db,r,{key,send}){
 requireClock(r.at);requirePermission(actorFromDb(db,r.actorId),"analytics.read",r.storeId);
 const token=randomUUID();
 const job=transaction(db,()=>{
  db.prepare("INSERT INTO stock_delivery_gate(store_id,next_at) VALUES(?,?) ON CONFLICT DO NOTHING").run(r.storeId,r.at);
  const g=db.prepare("SELECT * FROM stock_delivery_gate WHERE store_id=?").get(r.storeId);
  if(Date.parse(g.next_at)>Date.parse(r.at)||g.lease_until&&Date.parse(g.lease_until)>Date.parse(r.at))return null;
  const j=db.prepare("SELECT t.*,s.state FROM stock_transfers t JOIN stock_transfer_state s USING(store_id,revision) WHERE t.store_id=? ORDER BY revision DESC LIMIT 1").get(r.storeId);
  if(!j||j.state!=="pending")return null;
  db.prepare("UPDATE stock_delivery_gate SET claim_token=?,lease_until=? WHERE store_id=?").run(token,new Date(Date.parse(r.at)+60000).toISOString(),r.storeId);
  return j;
 });
 if(!job)return {status:"idle"};
 const result=await Promise.resolve().then(()=>send({storeId:r.storeId,json:job.json,signature:signSnapshot(job.json,key)})).then(value=>({value}),()=>({error:"transport_failed"}));
 return transaction(db,()=>{
  const g=db.prepare("SELECT * FROM stock_delivery_gate WHERE store_id=?").get(r.storeId);
  if(g.claim_token!==token)return {status:"stale",revision:job.revision};
  const current=db.prepare("SELECT * FROM stock_transfer_state WHERE store_id=? AND revision=?").get(r.storeId,job.revision);
  if(result.value?.revision===job.revision&&(result.value.replayed===true||result.value.replayed===false)){
   db.prepare("UPDATE stock_delivery_gate SET attempts=0,next_at=?,claim_token=NULL,lease_until=NULL WHERE store_id=?").run(r.at,r.storeId);
   if(current.state==="pending")db.prepare("UPDATE stock_transfer_state SET state='sent',attempts=attempts+1,last_error=NULL WHERE store_id=? AND revision=?").run(r.storeId,job.revision);
   return {status:current.state==="pending"?"sent":current.state,revision:job.revision};
  }
  const next=new Date(Date.parse(r.at)+Math.min(300000,5000*2**Math.min(g.attempts,6))).toISOString();
  db.prepare("UPDATE stock_delivery_gate SET attempts=attempts+1,next_at=?,claim_token=NULL,lease_until=NULL WHERE store_id=?").run(next,r.storeId);
  if(current.state==="pending")db.prepare("UPDATE stock_transfer_state SET attempts=attempts+1,next_at=?,last_error=? WHERE store_id=? AND revision=?").run(next,result.error??"invalid_ack",r.storeId,job.revision);
  return {status:"retry",revision:job.revision,nextAt:next};
 });
}

export function dailyStockFile(db,{actorId,storeId,businessDate}){
 requirePermission(actorFromDb(db,actorId),"analytics.read",storeId);
 return db.prepare("SELECT revision,csv,created_at FROM daily_stock_exports WHERE store_id=? AND business_date=?").get(storeId,businessDate)??null;
}
