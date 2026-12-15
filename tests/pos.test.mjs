import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { ingestPosEvent,posReviewQueue } from "../packages/storage/pos-service.mjs";
import { holdOperation } from "../packages/storage/hold-service.mjs";
const at="2026-12-15T10:00:00Z";
function fixture(){
 const db=new DatabaseSync(":memory:");loadSchema(db);
 db.exec(`INSERT INTO stores(id,name) VALUES('s','Store'),('x','Other');
 INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200);
 INSERT INTO staff(id,role) VALUES('c','cashier'),('m','manager'),('w','warehouse');
 INSERT INTO staff_stores VALUES('c','s'),('m','s'),('w','s');
 INSERT INTO pos_sources VALUES('s','pos1','shelf_and_unallocated',1);
 INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('a','s','p','A','USE','2026-12-16'),('b','s','p','B','USE','2026-12-22'),('expired','s','p','X','USE','2026-12-14');
 INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('a0','a','RECEIPT',5),('b0','b','RECEIPT',10),('x0','expired','RECEIPT',100);
 INSERT INTO store_locations(store_id,code,kind) VALUES('s','S1','shelf'),('s','WH','warehouse');
 INSERT INTO lot_locations VALUES('a','S1',3),('b','WH',4);`);
 return db;
}
const req={actorId:"c",storeId:"s",sourceId:"pos1",externalId:"ticket1",kind:"sale",occurredAt:at,at,lines:[{lineRef:"1",barcode:"4006381333931",quantity:6}]};
const qty=(db,id)=>db.prepare("SELECT qty FROM lots WHERE id=?").get(id).qty;
test("finalized sale decrements eligible stock once, FEFO estimated; warehouse untouched",()=>{
 const db=fixture();try{
 const a=ingestPosEvent(db,req);assert.equal(a.status,"posted");
 assert.equal(ingestPosEvent(db,req).replayed,true);
 assert.equal(qty(db,"a"),0);assert.equal(qty(db,"b"),9);assert.equal(qty(db,"expired"),100);
 assert.equal(db.prepare("SELECT qty FROM lot_locations WHERE lot_id='b'").get().qty,4);
 assert.equal(db.prepare("SELECT count(*) n FROM pos_allocations WHERE lot_basis='estimated'").get().n,3);
 assert.throws(()=>ingestPosEvent(db,{...req,lines:[{...req.lines[0],quantity:7}]}),/POS_EVENT_CONFLICT/);
 }finally{db.close();}
});
test("external sale mismatch persists review, rolls back all lines and never consumes hold",()=>{
 const db=fixture();try{
 holdOperation(db,{id:"h",actorId:"w",lotId:"b",kind:"hold",quantity:5,reasonCode:"damage",expectedVersion:2,at});
 const r={...req,lines:[{...req.lines[0],quantity:2},{...req.lines[0],lineRef:"2",quantity:9}]};
 assert.equal(ingestPosEvent(db,r).reason,"insufficient_eligible_stock");assert.equal(qty(db,"a"),5);assert.equal(qty(db,"b"),10);
 assert.equal(ingestPosEvent(db,r).replayed,true);
 assert.equal(posReviewQueue(db,{actorId:"m",storeId:"s"}).length,1);
 assert.throws(()=>posReviewQueue(db,{actorId:"c",storeId:"s"}),/FORBIDDEN/);
 }finally{db.close();}
});
test("confirmed batch customer return quarantined, capped and idempotent",()=>{
 const db=fixture();try{
 ingestPosEvent(db,{...req,lines:[{...req.lines[0],quantity:2,batchCode:"A"}]});
 const a=db.prepare("SELECT id FROM pos_allocations").get();
 const r={...req,externalId:"return1",kind:"return",lines:[{lineRef:"1",allocationId:a.id,batchCode:"A",quantity:1}]};
 assert.equal(ingestPosEvent(db,r).status,"posted");assert.equal(ingestPosEvent(db,r).replayed,true);
 assert.equal(qty(db,"a"),4);assert.equal(db.prepare("SELECT qty FROM lot_held WHERE lot_id='a'").get().qty,1);
 assert.equal(ingestPosEvent(db,{...r,externalId:"return2",lines:[{...r.lines[0],quantity:2}]}).reason,"return_exceeds_sale");
 }finally{db.close();}
});
test("unauthorized source, role and cross-store reject; prior-day event held for review",()=>{
 const db=fixture();try{
 assert.throws(()=>ingestPosEvent(db,{...req,sourceId:"other"}),/POS_SOURCE_NOT_AUTHORIZED/);
 assert.throws(()=>ingestPosEvent(db,{...req,actorId:"w"}),/FORBIDDEN/);
 assert.throws(()=>ingestPosEvent(db,{...req,storeId:"x"}),/FORBIDDEN/);
 assert.equal(ingestPosEvent(db,{...req,occurredAt:"2026-12-14T10:00:00Z"}).reason,"event_time_review");assert.equal(qty(db,"a"),5);
 }finally{db.close();}
});

import { retryPosReview } from "../packages/storage/pos-review-service.mjs";
import { importPosDocument } from "../packages/storage/pos-adapter-service.mjs";
test("manager retries immutable review after stock corrected; original replay sees latest result",()=>{
 const db=fixture();try{
 const r={...req,lines:[{...req.lines[0],quantity:12}]};
 const pending=ingestPosEvent(db,r);assert.equal(pending.status,"review");
 const review={id:"retry1",eventId:pending.eventId,actorId:"m",expectedRevision:0,at};
 assert.throws(()=>retryPosReview(db,{...review,actorId:"c"}),/FORBIDDEN/);
 assert.equal(retryPosReview(db,review).status,"review");
 db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('extra','b','RECEIPT',3)").run();
 assert.throws(()=>retryPosReview(db,{...review,id:"stale"}),/STALE_OR_RESOLVED/);
 const done={...review,id:"retry2",expectedRevision:1};
 assert.equal(retryPosReview(db,done).status,"posted");
 assert.equal(retryPosReview(db,done).replayed,true);
 assert.equal(ingestPosEvent(db,r).status,"posted");
 assert.equal(posReviewQueue(db,{actorId:"m",storeId:"s"}).length,0);
 assert.equal(qty(db,"b"),6);
 assert.equal(db.prepare("SELECT status FROM pos_results").get().status,"review");
 }finally{db.close();}
});
test("standard POS adapter ignores cancelled basket and returns by external document and line",()=>{
 const db=fixture();try{
 const ctx={actorId:"c",storeId:"s",sourceId:"pos1",at};
 const document={id:"D1",status:"finalized",kind:"sale",occurredAt:at,lines:[{id:"L1",barcode:"4006381333931",quantity:4,batchCode:"A"}]};
 assert.equal(importPosDocument(db,{...document,status:"cancelled"},ctx).ignored,true);
 assert.equal(qty(db,"a"),5);
 assert.equal(importPosDocument(db,document,ctx).status,"posted");
 const ret={id:"R1",status:"finalized",kind:"return",occurredAt:at,lines:[{id:"L1",originalDocumentId:"D1",originalLineId:"L1",batchCode:"A",quantity:4}]};
 assert.equal(importPosDocument(db,ret,ctx).status,"posted");
 assert.equal(qty(db,"a"),5);assert.equal(db.prepare("SELECT qty FROM lot_held WHERE lot_id='a'").get().qty,4);
 assert.equal(importPosDocument(db,{...ret,id:"R2"},ctx).reason,"return_exceeds_sale");
 }finally{db.close();}
});

import { recordCount,decideCount } from "../packages/storage/count-service.mjs";
test("a count after external sale blocks blind retry and late application",()=>{
 const db=fixture();try{
 const event={...req,lines:[{...req.lines[0],quantity:12}]};
 const p=ingestPosEvent(db,event);assert.equal(p.status,"review");
 recordCount(db,{id:"cut",actorId:"w",lotId:"b",scope:"unallocated",physical:3,expectedVersion:2,at:"2026-12-15T10:01:00Z"});
 decideCount(db,{countId:"cut",actorId:"m",decision:"approved",reasonCode:"count_difference",at:"2026-12-15T10:02:00Z"});
 const before=qty(db,"b");
 assert.equal(retryPosReview(db,{id:"cutretry",eventId:p.eventId,actorId:"m",expectedRevision:0,at:"2026-12-15T10:03:00Z"}).reason,"count_cutoff_review");
 assert.equal(qty(db,"b"),before);
 assert.equal(ingestPosEvent(db,{...req,externalId:"late",at:"2026-12-15T10:03:00Z"}).reason,"count_cutoff_review");
 }finally{db.close();}
});
test("return preceding original sale is retained for review",()=>{
 const db=fixture();try{
 ingestPosEvent(db,{...req,lines:[{...req.lines[0],quantity:1,batchCode:"A"}]});
 const a=db.prepare("SELECT id FROM pos_allocations").get();
 const result=ingestPosEvent(db,{...req,externalId:"early",kind:"return",occurredAt:"2026-12-15T09:59:00Z",lines:[{lineRef:"1",allocationId:a.id,batchCode:"A",quantity:1}]});
 assert.equal(result.reason,"return_before_sale");assert.equal(qty(db,"a"),4);
 }finally{db.close();}
});
test("malformed finalized document retains rejection without raw private payload",()=>{
 const db=fixture();try{
 const ctx={actorId:"c",storeId:"s",sourceId:"pos1",at};
 const doc={id:"bad",sequence:1,status:"finalized",kind:"sale",occurredAt:at,lines:[{id:"x",barcode:"4006381333931",quantity:0,customer:"secret"}]};
 assert.equal(importPosDocument(db,doc,ctx).status,"rejected");
 const rejection=db.prepare("SELECT * FROM pos_rejections").get();
 assert.equal(rejection.sequence,1);assert.equal(rejection.reason_code,"INVALID_POS_LINE");
 assert.equal(JSON.stringify(rejection).includes("secret"),false);assert.equal(qty(db,"a"),5);
 }finally{db.close();}
});

import { settleCountedSale } from "../packages/storage/pos-count-settlement.mjs";
test("confirmed single line already counted is reconciled without another deduction",()=>{
 const db=fixture();try{
 const at2="2026-12-15T10:02:00Z";
 recordCount(db,{id:"cut2",actorId:"w",lotId:"a",scope:"location",location:"S1",physical:1,expectedVersion:2,at:"2026-12-15T10:01:00Z"});
 decideCount(db,{countId:"cut2",actorId:"m",decision:"approved",reasonCode:"count_difference",at:at2});
 const input={...req,at:at2,lines:[{...req.lines[0],quantity:2,batchCode:"A"}]};
 const pending=ingestPosEvent(db,input);assert.equal(pending.reason,"count_cutoff_review");
 const r={id:"settle1",eventId:pending.eventId,countId:"cut2",actorId:"m",expectedRevision:0,confirmedIncluded:true,at:at2};
 assert.throws(()=>settleCountedSale(db,{...r,actorId:"c"}),/FORBIDDEN/);
 assert.equal(settleCountedSale(db,r).status,"reconciled");assert.equal(settleCountedSale(db,r).replayed,true);
 assert.equal(qty(db,"a"),3);assert.equal(ingestPosEvent(db,input).status,"reconciled");
 assert.equal(posReviewQueue(db,{actorId:"m",storeId:"s"}).length,0);
 assert.throws(()=>retryPosReview(db,{id:"again",eventId:pending.eventId,actorId:"m",expectedRevision:1,at:at2}),/STALE_OR_RESOLVED/);
 }finally{db.close();}
});
