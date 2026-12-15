// The runtime calls this tick periodically. No network I/O inside SQLite transactions.
import { exportStockSnapshot } from "./stock-export-service.mjs";
import { transaction,actorFromDb,requireClock } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { signSnapshot } from "../integration/snapshot-signature.mjs";
export function queueStockTransfer(db,r){
 const e=exportStockSnapshot(db,r);
 return transaction(db,()=>{
  const {storeId,revision,businessDate}=e.snapshot;
  const latest=db.prepare("SELECT MAX(revision) n FROM stock_transfers WHERE store_id=?").get(storeId).n;
  if(latest!=null&&latest>revision)throw Error("STALE_EXPORT");
  db.prepare("INSERT INTO stock_transfers VALUES(?,?,?,?,?) ON CONFLICT DO NOTHING").run(storeId,revision,e.json,e.sha256,r.at);
  db.prepare("INSERT INTO stock_transfer_state(store_id,revision,state,next_at) VALUES(?,?,'pending',?) ON CONFLICT DO NOTHING").run(storeId,revision,r.at);
  db.prepare("UPDATE stock_transfer_state SET state='superseded' WHERE store_id=? AND revision<? AND state='pending'").run(storeId,revision);
  // Latest captured spreadsheet for the business date, even when publication is blocked.
  db.prepare("INSERT INTO daily_stock_exports VALUES(?,?,?,?,?) ON CONFLICT(store_id,business_date) DO UPDATE SET revision=excluded.revision,csv=excluded.csv,created_at=excluded.created_at WHERE excluded.revision>daily_stock_exports.revision").run(storeId,businessDate,revision,e.csv,r.at);
  return {revision,publicationReady:e.snapshot.publicationReady};
 });
}
export async function deliverLatestStock(db,r,{key,send}){
 requireClock(r.at);requirePermission(actorFromDb(db,r.actorId),"analytics.read",r.storeId);
 const job=db.prepare("SELECT t.*,s.attempts,s.next_at,s.state FROM stock_transfers t JOIN stock_transfer_state s USING(store_id,revision) WHERE t.store_id=? ORDER BY revision DESC LIMIT 1").get(r.storeId);
 if(!job||job.state!=="pending"||Date.parse(job.next_at)>Date.parse(r.at))return {status:"idle"};
 const signature=signSnapshot(job.json,key);
 const result=await Promise.resolve().then(()=>send({storeId:r.storeId,json:job.json,signature})).then(value=>({value}),()=>({error:"transport_failed"}));
 return transaction(db,()=>{
  const current=db.prepare("SELECT * FROM stock_transfer_state WHERE store_id=? AND revision=?").get(r.storeId,job.revision);
  if(current.state!=="pending")return {status:current.state,revision:job.revision};
  if(result.value?.revision===job.revision&&(result.value.replayed===true||result.value.replayed===false)){
   db.prepare("UPDATE stock_transfer_state SET state='sent',attempts=attempts+1,last_error=NULL WHERE store_id=? AND revision=?").run(r.storeId,job.revision);
   return {status:"sent",revision:job.revision};
  }
  const next=new Date(Date.parse(r.at)+Math.min(300000,5000*2**Math.min(current.attempts,6))).toISOString();
  db.prepare("UPDATE stock_transfer_state SET attempts=attempts+1,next_at=?,last_error=? WHERE store_id=? AND revision=?").run(next,result.error??"invalid_ack",r.storeId,job.revision);
  return {status:"retry",revision:job.revision,nextAt:next};
 });
}
export function dailyStockFile(db,{actorId,storeId,businessDate}){
 requirePermission(actorFromDb(db,actorId),"analytics.read",storeId);
 return db.prepare("SELECT revision,csv,created_at FROM daily_stock_exports WHERE store_id=? AND business_date=?").get(storeId,businessDate)??null;
}
