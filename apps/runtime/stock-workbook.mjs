import { createHash,randomUUID } from "node:crypto";
import { mkdirSync,writeFileSync,renameSync,rmSync,existsSync } from "node:fs";
import { join,resolve } from "node:path";
import { stockWorkbook } from "../../packages/integration/stock-xlsx.mjs";
import { transaction } from "../../packages/storage/db-helpers.mjs";
import { signSnapshot,authenticateSnapshot } from "../../packages/integration/snapshot-signature.mjs";
export const mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
export const workbookEvidence=(storeId,revision,bytes)=>"sahin-xlsx-v1\n"+storeId+"\n"+revision+"\n"+createHash("sha256").update(bytes).digest("hex");
export function archiveWorkbook(dir,s,bytes=stockWorkbook(s)){
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(s.storeId)||!/^\d{4}-\d{2}-\d{2}$/.test(s.businessDate))throw Error("INVALID_ARCHIVE_PATH");
 const folder=join(resolve(dir),s.storeId);mkdirSync(folder,{recursive:true,mode:0o700});
 const filename=join(folder,s.businessDate+".xlsx"),temp=join(folder,".partial-"+randomUUID());
 try{writeFileSync(temp,bytes,{flag:"wx",mode:0o600});renameSync(temp,filename);}finally{rmSync(temp,{force:true});}
 return filename;
}
export async function sendWorkbook(endpoint,{storeId,revision,bytes,key,fetchImpl=fetch}){
 const u=new URL(endpoint);if(u.protocol!=="https:"||u.pathname!=="/api/v1/stock")throw Error("INVALID_WORKBOOK_ENDPOINT");u.pathname="/api/v1/stock.xlsx";
 const r=await fetchImpl(u,{method:"POST",redirect:"error",signal:AbortSignal.timeout(15000),headers:{"content-type":mime,"x-sahin-store":storeId,"x-sahin-revision":String(revision),"x-sahin-signature":signSnapshot(workbookEvidence(storeId,revision,bytes),key)},body:bytes});
 if(!r.ok)throw Error("WORKBOOK_TRANSFER_FAILED");const ack=await r.json();if(ack.revision!==revision||ack.archived!==true)throw Error("INVALID_WORKBOOK_ACK");return ack;
}
export function acceptWorkbook(db,{storeId,revision,bytes,signature,key,dir}){
 if(!Number.isSafeInteger(revision)||revision<1||!Buffer.isBuffer(bytes)||bytes.length>16*1024*1024)throw Error("INVALID_WORKBOOK");
 authenticateSnapshot(workbookEvidence(storeId,revision,bytes),signature,key);
 const row=db.prepare("SELECT revision,snapshot_json FROM central_snapshots WHERE store_id=? ORDER BY revision DESC LIMIT 1").get(storeId);
 if(!row||row.revision!==revision||!row.snapshot_json)throw Error("WORKBOOK_SNAPSHOT_REQUIRED");
 const snapshot=JSON.parse(row.snapshot_json),expected=stockWorkbook(snapshot);
 if(!expected.equals(bytes))throw Error("WORKBOOK_MISMATCH");
 const result=archiveVerifiedWorkbook(db,{snapshot,bytes,dir});return {revision:result.revision,archived:true};
}

// All authenticated archive endpoints share one monotonic revision journal.
export function archiveVerifiedWorkbook(db,{snapshot,bytes,dir}){
 const {storeId,businessDate,revision}=snapshot;
 const digest=createHash("sha256").update(JSON.stringify({snapshot,workbook:bytes.toString("base64")})).digest("hex");
 return transaction(db,()=>{
  const prior=db.prepare("SELECT * FROM central_workbook_archive WHERE store_id=? AND business_date=?").get(storeId,businessDate);
  if(prior&&prior.revision>revision)return {archived:true,businessDate,revision};
  if(prior&&prior.revision===revision&&prior.digest!==digest)throw Error("WORKBOOK_CONFLICT");
  archiveWorkbook(dir,snapshot,bytes);
  db.prepare("INSERT INTO central_workbook_archive VALUES(?,?,?,?) ON CONFLICT(store_id,business_date) DO UPDATE SET revision=excluded.revision,digest=excluded.digest").run(storeId,businessDate,revision,digest);
  return {archived:true,businessDate,revision};
 });
}
