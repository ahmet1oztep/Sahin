// Supplier document intake / İrsaliye taslağı / Lieferschein.
import { createHash, randomUUID } from "node:crypto";
import { transaction, readSnapshot, actorFromDb, writeAudit, outbox, requireClock } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
import { recordShortage } from "./receipt-costs.mjs";
import { resolveReceiptFindings } from "./receipt-findings.mjs";
const idOk=s=>typeof s==="string"&&/^[A-Za-z0-9._-]{1,80}$/.test(s);
const positive=n=>Number.isSafeInteger(n)&&n>0;

export function createReceiptDraft(db,request){return transaction(db,()=>createReceiptDraftInTransaction(db,request));}
// Internal adapter only; caller must own the write transaction.
export function createReceiptDraftInTransaction(db,{actorId,storeId,supplierId,externalRef,lines,at,importEvidence=null}){
  requireClock(at);
  const actor=actorFromDb(db,actorId);
  requirePermission(actor,"stock.receive",storeId);
  if(typeof externalRef!=="string"||!externalRef.trim()||externalRef.length>120||!Array.isArray(lines)||!lines.length||lines.length>5000)throw Error("INVALID_DOCUMENT");
  const ref=externalRef.trim();
  const clean=lines.map(l=>{
   if(!idOk(l.productId)||!positive(l.quantity))throw Error("INVALID_DOCUMENT_LINE");
   return {productId:l.productId,quantity:l.quantity};
  });
  const hash=createHash("sha256").update(JSON.stringify(clean)).digest("hex");
  const prior=db.prepare("SELECT r.id,d.content_hash FROM receipts r JOIN receipt_documents d ON d.receipt_id=r.id WHERE r.store_id=? AND r.supplier_id=? AND r.external_ref=?").get(storeId,supplierId,ref);
  if(prior){
   if(prior.content_hash!==hash)throw Error("DOCUMENT_CONFLICT");
    if(importEvidence){const old=db.prepare("SELECT * FROM receipt_import_evidence WHERE receipt_id=?").get(prior.id);if(!old||old.source_hash!==importEvidence.sourceHash||old.mapping_json!==JSON.stringify(importEvidence.mapping))throw Error("IMPORT_SOURCE_CONFLICT");}
   return {receiptId:prior.id,replayed:true};
  }
  const receiptId=randomUUID();
  db.prepare("INSERT INTO receipts(id,store_id,supplier_id,external_ref,status) VALUES(?,?,?,?,'draft')").run(receiptId,storeId,supplierId,ref);
  for(const l of clean){
   const profile=db.prepare("SELECT p.*,r.date_kind,r.case_gtin,r.units_per_case,r.last_cost_cents,r.vat_basis_points FROM products p LEFT JOIN receiving_profiles r ON r.product_id=p.id WHERE p.id=?").get(l.productId);
   if(!profile||!profile.date_kind)throw Error("PRODUCT_PROFILE_REQUIRED");
   const lineId=randomUUID();
   db.prepare("INSERT INTO receipt_lines(id,receipt_id,product_id,expected_qty,status) VALUES(?,?,?,?,'draft')").run(lineId,receiptId,l.productId,l.quantity);
   const expected={dateKind:profile.date_kind,barcodeKind:profile.gtin?"gtin":"internal",caseGtin:profile.case_gtin,unitsPerCase:profile.units_per_case,lastCostCents:profile.last_cost_cents,vatBasisPoints:profile.vat_basis_points};
   db.prepare("INSERT INTO receipt_expectations VALUES(?,?,?)").run(lineId,1,JSON.stringify(expected));
  }
  db.prepare("INSERT INTO receipt_documents VALUES(?,?,?,?)").run(receiptId,hash,actor.id,at);
  if(importEvidence){
   if(!/^[a-f0-9]{64}$/.test(importEvidence.sourceHash)||importEvidence.rowCount!==clean.length)throw Error("INVALID_IMPORT_EVIDENCE");
   db.prepare("INSERT INTO receipt_import_evidence VALUES(?,?,?,?)").run(receiptId,importEvidence.sourceHash,JSON.stringify(importEvidence.mapping),importEvidence.rowCount);
  }
  writeAudit(db,auditEvent({id:"draft:"+receiptId,actor,action:"receipt.create",storeId,targetId:receiptId,at,after:{status:"draft"},correlationId:receiptId}));
  return {receiptId,replayed:false};
}
export function receiptSummary(db,request){return readSnapshot(db,()=>receiptSummaryInTransaction(db,request));}
function receiptSummaryInTransaction(db,{actorId,receiptId}){
 const r=db.prepare("SELECT * FROM receipts WHERE id=?").get(receiptId);
 if(!r)throw Error("RECEIPT_NOT_FOUND");
 requirePermission(actorFromDb(db,actorId),"stock.read",r.store_id);
 const lines=db.prepare("SELECT id,product_id,expected_qty,received_qty,status,version FROM receipt_lines WHERE receipt_id=? ORDER BY rowid").all(receiptId);
 return {receiptId,status:r.status,version:r.version,lines,
  expected:lines.reduce((s,l)=>s+(l.expected_qty??0),0),accepted:lines.reduce((s,l)=>s+(l.status==="accepted"?l.received_qty:0),0),
  pending:lines.filter(l=>!["accepted","rejected"].includes(l.status)).length,
  differences:lines.filter(l=>l.status==="rejected"||l.status==="accepted"&&l.received_qty!==l.expected_qty).length};
}
export function rejectReceiptLine(db,{actorId,receiptId,lineId,receiptVersion,lineVersion,reasonCode,at}){
 return transaction(db,()=>{
  requireClock(at);
  const r=db.prepare("SELECT * FROM receipts WHERE id=?").get(receiptId);
  if(!r)throw Error("RECEIPT_NOT_FOUND");
  const actor=actorFromDb(db,actorId);requirePermission(actor,"receipt.reject",r.store_id);
  const l=db.prepare("SELECT * FROM receipt_lines WHERE id=? AND receipt_id=?").get(lineId,receiptId);
  if(!l||r.version!==receiptVersion||l.version!==lineVersion||!["draft","review"].includes(r.status)||!["draft","review","blocked"].includes(l.status))throw Error("STALE_OR_CLOSED");
  if(!["missing","wrong_product","damage","expired","supplier_refused","other"].includes(reasonCode))throw Error("INVALID_REASON");
  db.prepare("UPDATE receipt_lines SET status='rejected',received_qty=0,version=version+1 WHERE id=?").run(lineId);
  db.prepare("INSERT INTO receipt_rejections VALUES(?,?,?,?)").run(lineId,reasonCode,actor.id,at);
  recordShortage(db,l,0,at);
  writeAudit(db,auditEvent({id:"reject:"+lineId,actor,action:"receipt.reject",storeId:r.store_id,targetId:receiptId,at,after:{quantity:0,status:"rejected",reasonCode},correlationId:receiptId}));
  resolveReceiptFindings(db,{lineId,actorId:actor.id,at,rejected:true});
  return {status:"rejected"};
 });
}
export function closeReceipt(db,{actorId,receiptId,receiptVersion,at}){
 return transaction(db,()=>{
  requireClock(at);
  const r=db.prepare("SELECT * FROM receipts WHERE id=?").get(receiptId);
  if(!r)throw Error("RECEIPT_NOT_FOUND");
  const actor=actorFromDb(db,actorId);requirePermission(actor,"receipt.close",r.store_id);
  const summary=receiptSummaryInTransaction(db,{actorId,receiptId});
  if(r.status==="closed")return summary;
  if(r.version!==receiptVersion||!["draft","review"].includes(r.status)||!summary.lines.length||summary.pending)throw Error("UNRESOLVED_RECEIPT");
  db.prepare("UPDATE receipts SET status='closed',version=version+1 WHERE id=?").run(receiptId);
  writeAudit(db,auditEvent({id:"close:"+receiptId,actor,action:"receipt.close",storeId:r.store_id,targetId:receiptId,at,after:{quantity:summary.accepted,status:"closed"},correlationId:receiptId}));
  outbox(db,{id:"receipt.closed:"+receiptId,storeId:r.store_id,type:"receipt.closed",targetId:receiptId,payload:{receiptId,expected:summary.expected,accepted:summary.accepted,differences:summary.differences},at});
  return receiptSummaryInTransaction(db,{actorId,receiptId});
 });
}
