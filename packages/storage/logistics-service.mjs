// SSCC scan registration, not a claim of physical contents.
import { transaction,actorFromDb,requireClock,writeAudit,outbox } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { decodeScan,validCheckDigit } from "../domain/barcode.mjs";
import { auditEvent } from "../domain/audit.mjs";
export function registerLogisticUnit(db,{actorId,receiptId,receiptVersion,scan,at}){
 return transaction(db,()=>{
  requireClock(at);
  const receipt=db.prepare("SELECT * FROM receipts WHERE id=?").get(receiptId);
  if(!receipt)throw Error("RECEIPT_NOT_FOUND");
  const actor=actorFromDb(db,actorId);requirePermission(actor,"stock.receive",receipt.store_id);
  const code=typeof scan==="string"&&/^\d{18}$/.test(scan)&&validCheckDigit(scan)?scan:decodeScan(scan).sscc;
  if(!code)throw Error("INVALID_SSCC");
  const prior=db.prepare("SELECT receipt_id FROM logistics_units WHERE store_id=? AND sscc=?").get(receipt.store_id,code);
  if(prior){
   if(prior.receipt_id!==receiptId)return {status:"duplicate",sscc:code};
   return {status:"registered",sscc:code,replayed:true};
  }
  if(receipt.version!==receiptVersion||!["draft","review"].includes(receipt.status))throw Error("STALE_OR_CLOSED");
  db.prepare("INSERT INTO logistics_units VALUES(?,?,?)").run(receipt.store_id,code,receiptId);
  const id="sscc:"+receiptId+":"+code;
  writeAudit(db,auditEvent({id,actor,action:"receipt.create",storeId:receipt.store_id,targetId:receiptId,at,after:{status:"logistics_registered"},correlationId:receiptId}));
  outbox(db,{id,storeId:receipt.store_id,type:"receipt.logistics_registered",targetId:receiptId,payload:{receiptId,sscc:code},at});
  return {status:"registered",sscc:code,replayed:false};
 });
}
