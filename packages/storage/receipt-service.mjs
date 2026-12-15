// Local SQLite receiving transaction / Atomik mal kabul / Wareneingang.
// Authenticated actorId and clock are supplied by the trusted host, not a browser request.
import { createHash, randomUUID } from "node:crypto";
import { requirePermission } from "../domain/permissions.mjs";
import { planReceipt } from "../domain/receiving.mjs";
import { auditEvent } from "../domain/audit.mjs";

function transaction(db, operation) {
  db.exec("PRAGMA foreign_keys=ON");
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

function actorFromDb(db, id) {
  const row = db.prepare("SELECT * FROM staff WHERE id=?").get(id);
  if (!row) throw Error("FORBIDDEN");
  const storeIds = db.prepare("SELECT store_id FROM staff_stores WHERE staff_id=?").all(id).map(r=>r.store_id);
  return { id:row.id, role:row.role, active:row.active===1, allStores:row.all_stores===1, storeIds };
}

function context(db, request) {
  const receipt = db.prepare("SELECT r.*,s.timezone FROM receipts r JOIN stores s ON s.id=r.store_id WHERE r.id=?").get(request.receiptId);
  const line = db.prepare("SELECT * FROM receipt_lines WHERE id=? AND receipt_id=?").get(request.lineId,request.receiptId);
  if (!receipt || !line) throw Error("RECEIPT_NOT_FOUND");
  const actor = actorFromDb(db,request.actorId);
  requirePermission(actor,"stock.receive",receipt.store_id);
  return { receipt,line,actor };
}

function businessDay(at,timezone) {
  const d=new Date(at);
  if(typeof at!=="string"||!at.endsWith("Z")||!Number.isFinite(d.getTime()))throw Error("INVALID_CLOCK");
  const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d).map(x=>[x.type,x.value]));
  return p.year+"-"+p.month+"-"+p.day;
}

function normalizedObservation(value) {
  if (!value || typeof value!=="object") throw Error("INVALID_OBSERVATION");
  return Object.fromEntries(["barcode","symbology","unit","quantity","caseBarcode","countedUnits","batchCode","expiryDate","dateConfirmed","netCostCents"].map(k=>{
    const v=value[k]??null;
    if(v!==null&&typeof v!=="string"&&typeof v!=="boolean"&&!(typeof v==="number"&&Number.isFinite(v)))throw Error("INVALID_OBSERVATION");
    return [k,v];
  }));
}

function readyInput(db,request,c) {
  const {receipt,line,actor}=c;
  if (!["draft","review"].includes(receipt.status)||!["draft","review","blocked"].includes(line.status)) throw Error("RECEIPT_CLOSED");
  if (receipt.version!==request.receiptVersion||line.version!==request.lineVersion) throw Error("STALE_VERSION");
  const row=db.prepare("SELECT expected_json FROM receipt_expectations WHERE line_id=? AND line_version=?").get(line.id,line.version);
  const product=db.prepare("SELECT gtin,internal_code FROM products WHERE id=?").get(line.product_id);
  if(!row||!product)throw Error("EXPECTATION_MISSING");
  const e=JSON.parse(row.expected_json);
  const expected={...e,productId:line.product_id,expectedQty:line.expected_qty,gtin:product.gtin,internalCode:product.internal_code};
  const observed=normalizedObservation(request.observed);
  return {actor,storeId:receipt.store_id,deliveryId:receipt.id,lineId:line.id,expected,observed,asOf:businessDay(request.at,receipt.timezone),receiptVersion:receipt.version,lineVersion:line.version};
}

function writeAudit(db,event) {
  db.prepare("INSERT INTO audit_events(id,actor_id,store_id,action,target_type,target_id,at_utc,before_json,after_json,correlation_id) VALUES(?,?,?,?,?,?,?,?,?,?)").run(event.id,event.actorId,event.storeId,event.action,event.targetType,event.targetId,event.at,event.before==null?null:JSON.stringify(event.before),event.after==null?null:JSON.stringify(event.after),event.correlationId);
}

function requestHash(request) {
  return createHash("sha256").update(JSON.stringify([request.receiptId,request.lineId,request.receiptVersion,request.lineVersion,request.approvalId??null,normalizedObservation(request.observed)])).digest("hex");
}

// A manager explicitly accepts the exact observed quantities and conditions.
export function approveReceiptLine(db, request) {
  return transaction(db,()=>{
    const c=context(db,request);
    requirePermission(c.actor,"receipt.approve",c.receipt.store_id);
    const input=readyInput(db,request,c);
    const plan=planReceipt(input);
    if(plan.status!=="awaiting_approval")throw Error("NOT_APPROVABLE");
    const {observed,expected}=input;
    const snapshot={storeId:input.storeId,deliveryId:input.deliveryId,lineId:input.lineId,quantity:plan.quantity,
      declaredQuantity:plan.declaredQuantity,countedUnits:observed.countedUnits??null,codes:plan.findings.map(x=>x.code).sort().join(","),
      expiryDate:observed.expiryDate,batchCode:observed.batchCode,productId:expected.productId,dateKind:expected.dateKind,
      netCostCents:observed.netCostCents??null,receiptVersion:input.receiptVersion,lineVersion:input.lineVersion,approvedOn:input.asOf};
    const id=randomUUID();
    db.prepare("INSERT INTO receipt_approvals(id,receipt_id,line_id,approved_by,receipt_version,line_version,approved_on,snapshot_json) VALUES(?,?,?,?,?,?,?,?)").run(id,c.receipt.id,c.line.id,c.actor.id,input.receiptVersion,input.lineVersion,input.asOf,JSON.stringify(snapshot));
    writeAudit(db,auditEvent({id:"approval:"+id,actor:c.actor,action:"receipt.approve",storeId:input.storeId,targetId:c.receipt.id,at:request.at,after:{quantity:plan.quantity,status:"approved"},correlationId:c.receipt.id}));
    return {approvalId:id,quantity:plan.quantity};
  });
}

// The stock entry, accepted line, audit and outbox are committed or rolled back together.
export function postReceiptLine(db,request) {
  return transaction(db,()=>{
    const c=context(db,request);
    const hash=requestHash(request);
    const prior=db.prepare("SELECT event_id,request_hash FROM receipt_postings WHERE line_id=?").get(c.line.id);
    if(prior){
      if(prior.request_hash!==hash)throw Error("IDEMPOTENCY_CONFLICT");
      return {status:"posted",eventId:prior.event_id,replayed:true};
    }
    const input=readyInput(db,request,c);
    let approval=null;
    if(request.approvalId){
      const a=db.prepare("SELECT * FROM receipt_approvals WHERE id=? AND receipt_id=? AND line_id=?").get(request.approvalId,c.receipt.id,c.line.id);
      if(!a)throw Error("APPROVAL_NOT_FOUND");
      approval={...JSON.parse(a.snapshot_json),actor:actorFromDb(db,a.approved_by),receiptVersion:a.receipt_version,lineVersion:a.line_version,approvedOn:a.approved_on};
    }
    const plan=planReceipt({...input,approval});
    if(plan.status!=="ready")return {status:plan.status,findings:plan.findings};
    const e=plan.event;
    let lot=db.prepare("SELECT * FROM lots WHERE store_id=? AND product_id=? AND lot_code=?").get(e.storeId,e.productId,e.batchCode);
    if(lot&&(lot.expiry_date!==e.expiryDate||lot.date_kind!==e.dateKind))throw Error("LOT_DATE_CONFLICT");
    if(!lot){
      const id=randomUUID();
      db.prepare("INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES(?,?,?,?,?,?)").run(id,e.storeId,e.productId,e.batchCode,e.dateKind,e.expiryDate);
      lot={id,qty:0};
    }
    db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta,created_at) VALUES(?,?,?,?,?)").run(e.id,lot.id,"RECEIPT",e.delta,request.at);
    const updated=db.prepare("UPDATE receipt_lines SET lot_id=?,received_qty=?,status='accepted',stock_event_id=?,version=version+1 WHERE id=? AND version=?").run(lot.id,e.delta,e.id,c.line.id,c.line.version);
    if(updated.changes!==1)throw Error("STALE_VERSION");
    db.prepare("INSERT INTO receipt_postings(line_id,event_id,request_hash,observed_json,approval_id,posted_by,posted_at) VALUES(?,?,?,?,?,?,?)").run(c.line.id,e.id,hash,JSON.stringify(input.observed),request.approvalId??null,c.actor.id,request.at);
    writeAudit(db,auditEvent({id:"audit:"+e.id,actor:c.actor,action:"stock.receive",storeId:e.storeId,targetId:lot.id,at:request.at,before:{quantity:lot.qty},after:{quantity:lot.qty+e.delta},correlationId:c.receipt.id}));
    db.prepare("INSERT INTO integration_outbox(id,store_id,event_type,aggregate_id,payload_json,state,created_at) VALUES(?,?,?,?,?,'pending',?)").run("outbox:"+e.id,e.storeId,"stock.received",lot.id,JSON.stringify({eventId:e.id,lotId:lot.id,delta:e.delta}),request.at);
    return {status:"posted",eventId:e.id,replayed:false};
  });
}
