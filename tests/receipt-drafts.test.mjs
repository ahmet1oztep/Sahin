import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { createReceiptDraft,receiptSummary,rejectReceiptLine,closeReceipt } from "../packages/storage/receipt-drafts.mjs";
import { approveReceiptLine,postReceiptLine } from "../packages/storage/receipt-service.mjs";
function fixture(){
 const db=new DatabaseSync(":memory:");
 loadSchema(db);
 db.exec(`INSERT INTO stores(id,name) VALUES('s','Store');
 INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200);
 INSERT INTO receiving_profiles(product_id,date_kind) VALUES('p','USE');
 INSERT INTO suppliers VALUES('sup','Supplier');
 INSERT INTO staff(id,role) VALUES('w','warehouse'),('m','manager');
 INSERT INTO staff_stores VALUES('w','s'),('m','s');`);
 return {db,at:"2026-12-15T08:00:00Z"};
}
test("duplicate document, partial receipt, rejection, closure and incident trail",()=>{
 const {db,at}=fixture();try{
  const draft={actorId:"w",storeId:"s",supplierId:"sup",externalRef:"D-1",lines:[{productId:"p",quantity:12},{productId:"p",quantity:5}],at};
  const {receiptId}=createReceiptDraft(db,draft);
  assert.equal(createReceiptDraft(db,draft).receiptId,receiptId);
  assert.throws(()=>createReceiptDraft(db,{...draft,lines:[{productId:"p",quantity:20}]}),/DOCUMENT_CONFLICT/);
  const [l,missing]=receiptSummary(db,{actorId:"w",receiptId}).lines;
  const request={actorId:"w",receiptId,lineId:l.id,receiptVersion:1,lineVersion:1,at,observed:{barcode:"4006381333931",unit:"each",quantity:12,countedUnits:10,batchCode:"A",expiryDate:"2026-12-22",dateConfirmed:true}};
  assert.equal(postReceiptLine(db,request).status,"awaiting_approval");
  postReceiptLine(db,request);
  assert.equal(db.prepare("SELECT count(*) n FROM incidents").get().n,1);
  assert.throws(()=>closeReceipt(db,{actorId:"m",receiptId,receiptVersion:1,at}),/UNRESOLVED/);
  const {approvalId}=approveReceiptLine(db,{...request,actorId:"m"});
  postReceiptLine(db,{...request,approvalId});
  assert.equal(db.prepare("SELECT status FROM incidents").get().status,"resolved");
  const reject={actorId:"m",receiptId,lineId:missing.id,receiptVersion:1,lineVersion:1,reasonCode:"missing",at};
  assert.throws(()=>rejectReceiptLine(db,{...reject,actorId:"w"}),/FORBIDDEN/);
  rejectReceiptLine(db,reject);
  const done=closeReceipt(db,{actorId:"m",receiptId,receiptVersion:1,at});
  assert.equal(done.status,"closed");assert.equal(done.expected,17);assert.equal(done.accepted,10);assert.equal(done.differences,2);
  assert.equal(db.prepare("SELECT qty FROM lots").get().qty,10);
 }finally{db.close();}
});
test("unknown profile rolls back entire document",()=>{
 const {db,at}=fixture();try{
  assert.throws(()=>createReceiptDraft(db,{actorId:"w",storeId:"s",supplierId:"sup",externalRef:"D-2",lines:[{productId:"p",quantity:12},{productId:"bad",quantity:2}],at}),/PRODUCT_PROFILE_REQUIRED/);
  assert.equal(db.prepare("SELECT count(*) n FROM receipts").get().n,0);
 }finally{db.close();}
});

import { receiptReviewQueue } from "../packages/storage/receipt-observations.mjs";
test("review evidence is durable, revisions invalidate old approvals",()=>{
 const {db,at}=fixture();try{
 const {receiptId}=createReceiptDraft(db,{actorId:"w",storeId:"s",supplierId:"sup",externalRef:"review",lines:[{productId:"p",quantity:12}],at});
 const [line]=receiptSummary(db,{actorId:"w",receiptId}).lines;
 const req={actorId:"w",receiptId,lineId:line.id,receiptVersion:1,lineVersion:1,at,observed:{barcode:"4006381333931",unit:"each",quantity:12,countedUnits:10,batchCode:"A",expiryDate:"2026-12-22",dateConfirmed:true}};
 const one=postReceiptLine(db,req);
 assert.equal(receiptSummary(db,{actorId:"w",receiptId}).lines[0].status,"review");
 assert.equal(receiptReviewQueue(db,{actorId:"m",storeId:"s"})[0].observed.countedUnits,10);
 assert.throws(()=>receiptReviewQueue(db,{actorId:"w",storeId:"s"}),/FORBIDDEN/);
 const a=approveReceiptLine(db,{...req,actorId:"m",observationId:one.observationId});
 assert.equal(approveReceiptLine(db,{...req,actorId:"m"}).approvalId,a.approvalId);
 const next={...req,observed:{...req.observed,countedUnits:9}};
 const two=postReceiptLine(db,next);
 assert.notEqual(two.observationId,one.observationId);
 assert.throws(()=>postReceiptLine(db,{...req,approvalId:a.approvalId}),/STALE_APPROVAL/);
 const b=approveReceiptLine(db,{...next,actorId:"m",observationId:two.observationId});
 assert.equal(postReceiptLine(db,{...next,approvalId:b.approvalId}).status,"posted");
 assert.equal(db.prepare("SELECT qty FROM lots").get().qty,9);
 }finally{db.close();}
});

import { splitReceiptLine, settleShortage, listShortages } from "../packages/storage/receipt-followup.mjs";
test("partition into two lots and settle a later shortage; cost evidence propagates",()=>{
 const {db,at}=fixture();try{
  db.exec("UPDATE receiving_profiles SET vat_basis_points=700 WHERE product_id='p'");
  const make=(ref,quantity)=>createReceiptDraft(db,{actorId:"w",storeId:"s",supplierId:"sup",externalRef:ref,lines:[{productId:"p",quantity}],at}).receiptId;
  const receiptId=make("split",12),lineId=receiptSummary(db,{actorId:"w",receiptId}).lines[0].id;
  assert.throws(()=>splitReceiptLine(db,{actorId:"w",receiptId,lineId,receiptVersion:1,lineVersion:1,quantities:[5,5],at}),/INVALID_SPLIT/);
  const split=splitReceiptLine(db,{actorId:"w",receiptId,lineId,receiptVersion:1,lineVersion:1,quantities:[5,7],at});
  const req={actorId:"w",receiptId,lineId,receiptVersion:2,lineVersion:2,at,observed:{barcode:"4006381333931",unit:"each",quantity:5,batchCode:"A",expiryDate:"2026-12-22",dateConfirmed:true,netCostCents:100}};
  assert.equal(postReceiptLine(db,req).status,"posted");
  const other={...req,lineId:split.lineIds[1],lineVersion:1,observed:{...req.observed,quantity:5,batchCode:"B",expiryDate:"2026-12-23"}};
  postReceiptLine(db,other);const a=approveReceiptLine(db,{...other,actorId:"m"});postReceiptLine(db,{...other,approvalId:a.approvalId});
  assert.equal(listShortages(db,{actorId:"m",storeId:"s"})[0].remaining_qty,2);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM lot_costs WHERE net_cost_cents=100").get().n,2);
  const follow=make("follow",2),next=receiptSummary(db,{actorId:"w",receiptId:follow}).lines[0].id;
  postReceiptLine(db,{...req,receiptId:follow,lineId:next,receiptVersion:1,lineVersion:1,observed:{...req.observed,quantity:2,batchCode:"C"}});
  const settle={actorId:"m",shortageLineId:split.lineIds[1],newLineId:next,quantity:2,at};
  settleShortage(db,settle);assert.equal(settleShortage(db,settle).replayed,true);
  assert.equal(listShortages(db,{actorId:"m",storeId:"s"}).length,0);
  assert.equal(db.prepare("SELECT SUM(qty) n FROM lots").get().n,12);
 }finally{db.close();}
});

import { registerLogisticUnit } from "../packages/storage/logistics-service.mjs";
import { validCheckDigit } from "../packages/domain/barcode.mjs";
test("SSCC replay is safe and another delivery cannot register the same logistic unit",()=>{
 const {db,at}=fixture();try{
 const make=externalRef=>createReceiptDraft(db,{actorId:"w",storeId:"s",supplierId:"sup",externalRef,lines:[{productId:"p",quantity:12}],at}).receiptId;
 const prefix="12345678901234567",code=Array.from({length:10},(_,i)=>prefix+i).find(validCheckDigit);
 const req={actorId:"w",receiptId:make("sscc1"),receiptVersion:1,scan:code,at};
 assert.equal(registerLogisticUnit(db,req).status,"registered");
 assert.equal(registerLogisticUnit(db,req).replayed,true);
 assert.equal(registerLogisticUnit(db,{...req,receiptId:make("sscc2")}).status,"duplicate");
 assert.equal(db.prepare("SELECT COUNT(*) n FROM logistics_units").get().n,1);
 }finally{db.close();}
});
