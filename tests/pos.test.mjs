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
