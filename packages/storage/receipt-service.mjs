// Local SQLite receiving transaction / Atomik mal kabul / Wareneingang.
// Authenticated actorId and clock are supplied by the trusted host, not a browser request.
import { createHash, randomUUID } from "node:crypto";
import { requirePermission } from "../domain/permissions.mjs";
import { planReceipt } from "../domain/receiving.mjs";
import { auditEvent } from "../domain/audit.mjs";
import { saveReceiptFindings, resolveReceiptFindings } from "./receipt-findings.mjs";

import { transaction, actorFromDb, businessDay, writeAudit, outbox } from "./db-helpers.mjs";

import { recordReceiptCost, recordShortage } from "./receipt-costs.mjs";
import { latestObservation, saveObservation } from "./receipt-observations.mjs";

function context(db, request) {
  const receipt = db.prepare("SELECT r.*,s.timezone FROM receipts r JOIN stores s ON s.id=r.store_id WHERE r.id=?").get(request.receiptId);
  const line = db.prepare("SELECT * FROM receipt_lines WHERE id=? AND receipt_id=?").get(request.lineId,request.receiptId);
  if (!receipt || !line) throw Error("RECEIPT_NOT_FOUND");
  const actor = actorFromDb(db,request.actorId);
  requirePermission(actor,"stock.receive",receipt.store_id);
  return { receipt,line,actor };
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
    const observation=latestObservation(db,input.lineId);
    if(!observation||observation.outcome!=="awaiting_approval"||observation.observed_json!==JSON.stringify(observed)||observation.receipt_version!==input.receiptVersion||observation.line_version!==input.lineVersion||businessDay(observation.at_utc,c.receipt.timezone)!==input.asOf)throw Error("OBSERVATION_REQUIRED");
    if(request.observationId&&request.observationId!==observation.id)throw Error("STALE_OBSERVATION");
    const previous=db.prepare("SELECT id FROM receipt_approvals WHERE observation_id=?").get(observation.id);
    if(previous)return {approvalId:previous.id,quantity:plan.quantity,replayed:true};
    const snapshot={storeId:input.storeId,deliveryId:input.deliveryId,lineId:input.lineId,quantity:plan.quantity,
      declaredQuantity:plan.declaredQuantity,countedUnits:observed.countedUnits??null,codes:plan.findings.map(x=>x.code).sort().join(","),
      expiryDate:observed.expiryDate,batchCode:observed.batchCode,productId:expected.productId,dateKind:expected.dateKind,
      netCostCents:observed.netCostCents??null,receiptVersion:input.receiptVersion,lineVersion:input.lineVersion,approvedOn:input.asOf};
    const id=randomUUID();
    db.prepare("INSERT INTO receipt_approvals(id,receipt_id,line_id,approved_by,receipt_version,line_version,approved_on,snapshot_json,observation_id) VALUES(?,?,?,?,?,?,?,?,?)").run(id,c.receipt.id,c.line.id,c.actor.id,input.receiptVersion,input.lineVersion,input.asOf,JSON.stringify(snapshot),observation.id);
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
      const latest=latestObservation(db,c.line.id);
      if(!latest||a.observation_id!==latest.id)throw Error("STALE_APPROVAL");
      approval={...JSON.parse(a.snapshot_json),actor:actorFromDb(db,a.approved_by),receiptVersion:a.receipt_version,lineVersion:a.line_version,approvedOn:a.approved_on};
    }
    const plan=planReceipt({...input,approval});
    if(plan.status!=="ready"){
      const observation=saveObservation(db,{input,plan,at:request.at});
      db.prepare("UPDATE receipt_lines SET status=? WHERE id=?").run(plan.status==="blocked"?"blocked":"review",c.line.id);
      saveReceiptFindings(db,{receipt:c.receipt,line:c.line,actor:c.actor,findings:plan.findings,status:plan.status,at:request.at,observationId:observation.id});
      if(plan.findings.some(x=>x.route!=="local"))db.prepare("INSERT INTO integration_outbox(id,store_id,event_type,aggregate_id,payload_json,state,created_at) VALUES(?,?,?,?,?,'pending',?) ON CONFLICT(id) DO NOTHING").run("review:"+observation.id,c.receipt.store_id,"receipt.review",c.line.id,JSON.stringify({observationId:observation.id,receiptId:c.receipt.id,lineId:c.line.id}),request.at);
      return {status:plan.status,findings:plan.findings,observationId:observation.id};
    }
    saveObservation(db,{input,plan,at:request.at});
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
    recordReceiptCost(db,{eventId:e.id,lotId:lot.id,supplierId:c.receipt.supplier_id,netCostCents:input.observed.netCostCents,vatBasisPoints:input.expected.vatBasisPoints});
    recordShortage(db,c.line,e.delta,request.at);
    db.prepare("INSERT INTO receipt_postings(line_id,event_id,request_hash,observed_json,approval_id,posted_by,posted_at) VALUES(?,?,?,?,?,?,?)").run(c.line.id,e.id,hash,JSON.stringify(input.observed),request.approvalId??null,c.actor.id,request.at);
    writeAudit(db,auditEvent({id:"audit:"+e.id,actor:c.actor,action:"stock.receive",storeId:e.storeId,targetId:lot.id,at:request.at,before:{quantity:lot.qty},after:{quantity:lot.qty+e.delta},correlationId:c.receipt.id}));
    outbox(db,{id:"outbox:"+e.id,storeId:e.storeId,type:"stock.received",targetId:lot.id,payload:{eventId:e.id,lotId:lot.id,delta:e.delta},at:request.at});
    resolveReceiptFindings(db,{lineId:c.line.id,actorId:c.actor.id,at:request.at});
    return {status:"posted",eventId:e.id,replayed:false};
  });
}
