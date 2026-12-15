// Daily archives are independent of the latest-stock publication channel.
// The signed envelope includes the original snapshot and the exact generated XLSX.
// Old business dates are accepted for archive only; they can never update public stock.
import { createHash } from "node:crypto";
import { stockWorkbook } from "../../packages/integration/stock-xlsx.mjs";
import { signSnapshot,authenticateSnapshot } from "../../packages/integration/snapshot-signature.mjs";
import { validateSnapshot } from "../../packages/integration/snapshot-validation.mjs";
import { transaction } from "../../packages/storage/db-helpers.mjs";
import { archiveWorkbook } from "./stock-workbook.mjs";

/** Persist the most recent local workbook even when no network is available. */
export function captureDailyWorkbook(db,storeId,dir){
 const row=db.prepare("SELECT * FROM daily_workbook_queue WHERE store_id=? AND archived_revision<revision ORDER BY business_date LIMIT 1").get(storeId);
 if(!row)return null;
 const snapshot=JSON.parse(row.snapshot_json);
 archiveWorkbook(dir,snapshot);
 db.prepare("UPDATE daily_workbook_queue SET archived_revision=? WHERE store_id=? AND business_date=? AND revision=?").run(row.revision,storeId,row.business_date,row.revision);
 return snapshot;
}

/** Retry oldest unsent day first. The durable ACK is per day and revision. */
export async function deliverDailyWorkbook(db,{storeId,endpoint,key,dir,fetchImpl=fetch}){
 const row=db.prepare("SELECT * FROM daily_workbook_queue WHERE store_id=? AND sent_revision<revision ORDER BY business_date LIMIT 1").get(storeId);
 if(!row)return {status:"idle"};
 const snapshot=JSON.parse(row.snapshot_json),bytes=stockWorkbook(snapshot);
 const json=JSON.stringify({snapshot,workbook:bytes.toString("base64")});
 const url=new URL(endpoint);
 if(url.protocol!=="https:"||url.pathname!=="/api/v1/stock")throw Error("INVALID_WORKBOOK_ENDPOINT");
 url.pathname="/api/v1/daily-stock";
 const response=await fetchImpl(url,{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),headers:{"content-type":"application/json","x-sahin-store":storeId,"x-sahin-signature":signSnapshot(json,key)},body:json});
 if(!response.ok)throw Error("DAILY_WORKBOOK_TRANSFER_FAILED");
 const ack=await response.json();
 if(ack.revision!==row.revision||ack.businessDate!==row.business_date||ack.archived!==true)throw Error("INVALID_WORKBOOK_ACK");
 db.prepare("UPDATE daily_workbook_queue SET sent_revision=MAX(sent_revision,?) WHERE store_id=? AND business_date=?").run(row.revision,storeId,row.business_date);
 return {status:"sent",businessDate:row.business_date,revision:row.revision};
}

/** Verify the original snapshot and workbook without publishing historical data. */
export function acceptDailyWorkbook(db,{storeId,json,signature,key,dir,at}){
 authenticateSnapshot(json,signature,key);
 const store=db.prepare("SELECT timezone FROM central_stores WHERE id=? AND active=1").get(storeId);
 if(!store)throw Error("CENTRAL_STORE_NOT_AUTHORIZED");
 const envelope=JSON.parse(json),snapshot=validateSnapshot(envelope.snapshot,{storeId,timezone:store.timezone,receivedAt:at});
 if(typeof envelope.workbook!=="string"||envelope.workbook.length>24*1024*1024)throw Error("INVALID_WORKBOOK");
 const bytes=Buffer.from(envelope.workbook,"base64"),expected=stockWorkbook(snapshot);
 if(!bytes.equals(expected))throw Error("WORKBOOK_MISMATCH");
 const digest=createHash("sha256").update(json).digest("hex");
 return transaction(db,()=>{
  const prior=db.prepare("SELECT * FROM central_workbook_archive WHERE store_id=? AND business_date=?").get(storeId,snapshot.businessDate);
  if(prior&&prior.revision>snapshot.revision) return {archived:true,businessDate:snapshot.businessDate,revision:snapshot.revision};
  if(prior&&prior.revision===snapshot.revision&&prior.digest!==digest)throw Error("WORKBOOK_CONFLICT");
  archiveWorkbook(dir,snapshot,bytes);
  db.prepare("INSERT INTO central_workbook_archive VALUES(?,?,?,?) ON CONFLICT(store_id,business_date) DO UPDATE SET revision=excluded.revision,digest=excluded.digest").run(storeId,snapshot.businessDate,snapshot.revision,digest);
  return {archived:true,businessDate:snapshot.businessDate,revision:snapshot.revision};
 });
}
