// Multi-lot partition and later shortage settlement.
import { randomUUID } from "node:crypto";
import { transaction,actorFromDb,requireClock,writeAudit,outbox } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
export function splitReceiptLine(db,{actorId,receiptId,lineId,receiptVersion,lineVersion,quantities,at}){
 return transaction(db,()=>{
  requireClock(at);
  const r=db.prepare("SELECT * FROM receipts WHERE id=?").get(receiptId);
  if(!r)throw Error("RECEIPT_NOT_FOUND");
  const actor=actorFromDb(db,actorId);requirePermission(actor,"stock.receive",r.store_id);
  const l=db.prepare("SELECT * FROM receipt_lines WHERE id=? AND receipt_id=?").get(lineId,receiptId);
  if(!l||r.version!==receiptVersion||l.version!==lineVersion||r.status!=="draft"||l.status!=="draft"||db.prepare("SELECT id FROM receipt_observations WHERE line_id=?").get(lineId))throw Error("STALE_OR_OBSERVED");
  if(!Array.isArray(quantities)||quantities.length<2||quantities.length>100||quantities.some(q=>!Number.isSafeInteger(q)||q<=0)||quantities.reduce((a,b)=>a+b,0)!==l.expected_qty)throw Error("INVALID_SPLIT");
  const e=db.prepare("SELECT expected_json FROM receipt_expectations WHERE line_id=? AND line_version=?").get(lineId,lineVersion);
  if(!e)throw Error("EXPECTATION_MISSING");
  db.prepare("UPDATE receipt_lines SET expected_qty=?,version=version+1 WHERE id=?").run(quantities[0],lineId);
  db.prepare("INSERT INTO receipt_expectations VALUES(?,?,?)").run(lineId,lineVersion+1,e.expected_json);
  const ids=[lineId];
  for(const qty of quantities.slice(1)){
   const child=randomUUID();ids.push(child);
   db.prepare("INSERT INTO receipt_lines(id,receipt_id,product_id,expected_qty,status) VALUES(?,?,?,?,'draft')").run(child,receiptId,l.product_id,qty);
   db.prepare("INSERT INTO receipt_expectations VALUES(?,?,?)").run(child,1,e.expected_json);
   db.prepare("INSERT INTO receipt_line_splits VALUES(?,?,?,?,?)").run(lineId,child,l.expected_qty,actor.id,at);
  }
  db.prepare("UPDATE receipts SET version=version+1 WHERE id=?").run(receiptId);
  writeAudit(db,auditEvent({id:"split:"+randomUUID(),actor,action:"receipt.create",storeId:r.store_id,targetId:receiptId,at,before:{quantity:l.expected_qty},after:{quantity:l.expected_qty,status:"split"},correlationId:receiptId}));
  return {lineIds:ids,receiptVersion:receiptVersion+1};
 });
}
export function settleShortage(db,{actorId,shortageLineId,newLineId,quantity,at}){
 return transaction(db,()=>{
  requireClock(at);
  const r=db.prepare("SELECT r.* FROM receipts r JOIN receipt_lines l ON l.receipt_id=r.id WHERE l.id=?").get(shortageLineId);
  if(!r)throw Error("RECEIPT_NOT_FOUND");
  const actor=actorFromDb(db,actorId);requirePermission(actor,"receipt.approve",r.store_id);
  if(!Number.isSafeInteger(quantity)||quantity<=0)throw Error("INVALID_QUANTITY");
  const prior=db.prepare("SELECT * FROM shortage_fulfilments WHERE new_line_id=?").get(newLineId);
  if(prior){if(prior.shortage_line_id!==shortageLineId||prior.qty!==quantity)throw Error("IDEMPOTENCY_CONFLICT");return {replayed:true};}
  db.prepare("INSERT INTO shortage_fulfilments VALUES(?,?,?,?,?)").run(shortageLineId,newLineId,quantity,actor.id,at);
  writeAudit(db,auditEvent({id:"fulfil:"+newLineId,actor,action:"receipt.approve",storeId:r.store_id,targetId:r.id,at,after:{quantity,status:"shortage_settled"},correlationId:r.id}));
  outbox(db,{id:"fulfil:"+newLineId,storeId:r.store_id,type:"receipt.shortage_settled",targetId:r.id,payload:{shortageLineId,newLineId,quantity},at});
  return {replayed:false};
 });
}
export function listShortages(db,{actorId,storeId}){
 requirePermission(actorFromDb(db,actorId),"stock.read",storeId);
 return db.prepare("SELECT s.*,l.product_id,r.supplier_id,r.external_ref FROM open_receipt_shortages s JOIN receipt_lines l ON l.id=s.line_id JOIN receipts r ON r.id=l.receipt_id WHERE r.store_id=? AND s.remaining_qty>0").all(storeId);
}
