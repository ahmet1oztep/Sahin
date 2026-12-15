import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { exportStockSnapshot } from "../packages/storage/stock-export-service.mjs";
import { ingestPosEvent } from "../packages/storage/pos-service.mjs";
import { recordPosCheckpoint,verifyBatch } from "../packages/storage/pos-integrity.mjs";
import { holdOperation } from "../packages/storage/hold-service.mjs";
const at="2026-12-15T10:00:00Z";
test("store snapshot follows sale and hold, includes zero lots and flags unresolved POS reviews",()=>{
 const db=new DatabaseSync(":memory:");try{
 loadSchema(db);
 db.exec(`INSERT INTO stores(id,name) VALUES('s','Store'),('x','Other');
 INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','=Milch','Süt',200);
 INSERT INTO staff(id,role) VALUES('m','manager'),('c','cashier'),('w','warehouse');
 INSERT INTO staff_stores VALUES('m','s'),('c','s'),('w','s');
 INSERT INTO pos_sources VALUES('s','pos1','shelf_and_unallocated',1);
 INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('a','s','p','A','USE','2026-12-16'),('b','s','p','B','USE','2026-12-22'),('x','x','p','X','USE','2026-12-22');
 INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('a0','a','RECEIPT',5),('b0','b','RECEIPT',10),('x0','x','RECEIPT',100);
 INSERT INTO product_prices VALUES('s','p','2026-12-15',180);`);
 holdOperation(db,{id:"h",actorId:"w",lotId:"b",kind:"hold",quantity:2,reasonCode:"damage",expectedVersion:2,at});
 const r={actorId:"c",storeId:"s",sourceId:"pos1",externalId:"sale1",sequence:1,kind:"sale",occurredAt:at,at,lines:[{lineRef:"1",barcode:"4006381333931",quantity:5}]};
 ingestPosEvent(db,r);
 const input={actorId:"m",storeId:"s",at};
 assert.equal(exportStockSnapshot(db,input).snapshot.publicationReady,false);
 recordPosCheckpoint(db,{id:"cp",actorId:"c",storeId:"s",sourceId:"pos1",throughSequence:1,at});
 const e=exportStockSnapshot(db,input);
 assert.equal(e.snapshot.rows.length,2);assert.equal(e.snapshot.rows[0].physical,0);assert.equal(e.snapshot.rows[1].available,8);
 assert.equal(e.snapshot.rows[1].priceCents,180);assert.equal(e.snapshot.publicationReady,true);assert.equal(e.snapshot.rows[1].offerEligible,false);
 assert.match(e.csv,/"'=Milch"/);assert.equal(exportStockSnapshot(db,input).sha256,e.sha256);
 assert.throws(()=>exportStockSnapshot(db,{...input,actorId:"c"}),/FORBIDDEN/);
 assert.throws(()=>exportStockSnapshot(db,{...input,storeId:"x"}),/FORBIDDEN/);
 verifyBatch(db,{id:"v",actorId:"m",lotId:"b",expectedVersion:3,physical:10,batchCode:"B",expiryDate:"2026-12-22",at});
 assert.equal(exportStockSnapshot(db,input).snapshot.rows[1].offerEligible,true);
 assert.equal(exportStockSnapshot(db,{...input,at:"2026-12-15T10:06:00Z"}).snapshot.publicationReady,false);
 ingestPosEvent(db,{...r,externalId:"sale2",sequence:2,lines:[{...r.lines[0],quantity:100}]});
 const q=exportStockSnapshot(db,input).snapshot;assert.equal(q.pendingPosReviews,1);assert.equal(q.publicationReady,false);
 }finally{db.close();}
});
