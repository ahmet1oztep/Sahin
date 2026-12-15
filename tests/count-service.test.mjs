import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { recordCount,decideCount,countReviewQueue } from "../packages/storage/count-service.mjs";
import { reverseEntry } from "../packages/storage/correction-service.mjs";
import { warehouseOperation } from "../packages/storage/warehouse-service.mjs";
const at="2026-12-15T08:00:00Z";
function fixture(){
 const db=new DatabaseSync(":memory:");loadSchema(db);
 db.exec(`INSERT INTO stores(id,name) VALUES('s','Store'),('x','Other');
 INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200);
 INSERT INTO staff(id,role) VALUES('w','warehouse'),('m','manager'),('x','manager');
 INSERT INTO staff_stores VALUES('w','s'),('m','s'),('x','x');
 INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('l','s','p','A','USE','2026-12-22');
 INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e','l','RECEIPT',12);
 INSERT INTO store_locations(store_id,code,kind) VALUES('s','WH','warehouse');`);
 return db;
}
test("count evidence is immutable, manager decides once and stale count needs recount",()=>{
 const db=fixture();try{
 const r={id:"c",actorId:"w",lotId:"l",physical:10,expectedVersion:2,at};
 assert.equal(recordCount(db,r).difference,-2);
 assert.equal(recordCount(db,r).replayed,true);
 assert.equal(db.prepare("SELECT qty FROM lots").get().qty,12);
 assert.throws(()=>countReviewQueue(db,{actorId:"x",storeId:"s"}),/FORBIDDEN/);
 const d={countId:"c",actorId:"m",decision:"approved",reasonCode:"count_difference",at};
 assert.throws(()=>decideCount(db,{...d,actorId:"w"}),/FORBIDDEN/);
 assert.equal(decideCount(db,d).eventId,"count:c");
 assert.equal(decideCount(db,d).replayed,true);
 assert.equal(db.prepare("SELECT qty FROM lots").get().qty,10);
 recordCount(db,{...r,id:"c2",physical:9,expectedVersion:3});
 warehouseOperation(db,{id:"m1",actorId:"w",lotId:"l",kind:"move",quantity:1,toLocation:"WH",reasonCode:"putaway",expectedVersion:3,at});
 assert.throws(()=>decideCount(db,{...d,countId:"c2"}),/RECOUNT_REQUIRED/);
 assert.equal(countReviewQueue(db,{actorId:"m",storeId:"s"})[0].stale,true);
 }finally{db.close();}
});
test("location count changes location and total atomically; whole count refuses allocated stock",()=>{
 const db=fixture();try{
 warehouseOperation(db,{id:"m1",actorId:"w",lotId:"l",kind:"move",quantity:8,toLocation:"WH",reasonCode:"putaway",expectedVersion:2,at});
 const r={id:"c",actorId:"w",lotId:"l",physical:6,expectedVersion:3,at};
 assert.throws(()=>recordCount(db,r),/COUNT_BY_LOCATION_REQUIRED/);
 recordCount(db,{...r,scope:"location",location:"WH"});
 const d={countId:"c",actorId:"m",decision:"approved",reasonCode:"count_difference",at};
 db.exec("CREATE TRIGGER fail_count BEFORE INSERT ON integration_outbox WHEN NEW.event_type='stock.count_decided' BEGIN SELECT RAISE(ABORT,'forced'); END;");
 assert.throws(()=>decideCount(db,d),/forced/);
 assert.equal(db.prepare("SELECT qty FROM lots").get().qty,12);
 assert.equal(db.prepare("SELECT qty FROM lot_locations").get().qty,8);
 db.exec("DROP TRIGGER fail_count");decideCount(db,d);
 assert.equal(db.prepare("SELECT qty FROM lots").get().qty,10);
 assert.equal(db.prepare("SELECT qty FROM lot_locations").get().qty,6);
 }finally{db.close();}
});
test("correction reverses adjustment only, with quantity cap and idempotency",()=>{
 const db=fixture();try{
 recordCount(db,{id:"c",actorId:"w",lotId:"l",physical:10,expectedVersion:2,at});
 decideCount(db,{countId:"c",actorId:"m",decision:"approved",reasonCode:"count_difference",at});
 const r={id:"r",actorId:"m",originalEventId:"count:c",quantity:1,expectedVersion:3,reasonCode:"entry_error",at};
 assert.throws(()=>reverseEntry(db,{...r,originalEventId:"e"}),/SOURCE_WORKFLOW_REQUIRED/);
 reverseEntry(db,r);assert.equal(reverseEntry(db,r).replayed,true);
 assert.equal(db.prepare("SELECT qty FROM lots").get().qty,11);
 assert.throws(()=>reverseEntry(db,{...r,id:"r2",quantity:2,expectedVersion:4}),/CORRECTION_EXCEEDS_EVENT/);
 }finally{db.close();}
});

test("new count supersedes pending evidence for same scope",()=>{
 const db=fixture();try{
 const r={id:"a",actorId:"w",lotId:"l",physical:10,expectedVersion:2,at};
 recordCount(db,r);recordCount(db,{...r,id:"b",physical:12});
 assert.equal(countReviewQueue(db,{actorId:"m",storeId:"s"}).length,0);
 assert.equal(db.prepare("SELECT decision FROM count_decisions WHERE count_id='a'").get().decision,"superseded");
 }finally{db.close();}
});
