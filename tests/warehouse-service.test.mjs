import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { warehouseOperation,warehouseStock } from "../packages/storage/warehouse-service.mjs";
function fixture(){
 const db=new DatabaseSync(":memory:");
 for(const f of ["schema.sql","management-schema.sql","governance-schema.sql","warehouse-schema.sql"])db.exec(readFileSync(new URL("../packages/storage/"+f,import.meta.url),"utf8"));
 db.exec(`INSERT INTO stores(id,name) VALUES('s','Store'),('other','Other');
 INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200);
 INSERT INTO suppliers VALUES('sup','Supplier');
 INSERT INTO staff(id,role) VALUES('w','warehouse'),('m','manager'),('x','warehouse');
 INSERT INTO staff_stores VALUES('w','s'),('m','s'),('x','other');
 INSERT INTO receipts VALUES('r','s','sup','D1','draft',1);
 INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('l','s','p','A','USE','2026-12-22');
 INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e','l','RECEIPT',12);
 INSERT INTO receipt_lines(id,receipt_id,product_id,lot_id,expected_qty,received_qty,status,stock_event_id) VALUES('line','r','p','l',12,12,'accepted','e');
 INSERT INTO store_locations(store_id,code,kind) VALUES('s','WH','warehouse'),('s','S1','shelf'),('other','X','shelf');
 INSERT INTO lot_costs VALUES('l',100,700);`);
 return {db,req:{id:"move1",actorId:"w",lotId:"l",kind:"move",quantity:8,fromLocation:null,toLocation:"WH",reasonCode:"putaway",expectedVersion:2,at:"2026-12-15T08:00:00Z"}};
}
test("location movement preserves total and prevents replay or excess allocation",()=>{
 const {db,req}=fixture();try{
  assert.throws(()=>warehouseOperation(db,{...req,actorId:"x"}),/FORBIDDEN/);
  warehouseOperation(db,req);
  assert.equal(warehouseOperation(db,req).replayed,true);
  assert.throws(()=>warehouseOperation(db,{...req,quantity:7}),/IDEMPOTENCY_CONFLICT/);
  assert.throws(()=>warehouseOperation(db,{...req,id:"new",quantity:5,expectedVersion:3}),/INSUFFICIENT/);
  assert.throws(()=>warehouseOperation(db,{...req,id:"new",quantity:1,toLocation:"X",expectedVersion:3}),/UNKNOWN_LOCATION/);
  warehouseOperation(db,{...req,id:"move2",quantity:3,expectedVersion:3,fromLocation:"WH",toLocation:"S1",reasonCode:"replenishment"});
  const s=warehouseStock(db,{actorId:"w",lotId:"l"});
  assert.equal(s.quantity,12);assert.equal(s.unallocated,4);assert.equal(s.locations.reduce((a,l)=>a+l.qty,0),8);
  assert.equal(db.prepare("SELECT count(*) n FROM stock_events").get().n,1);
 }finally{db.close();}
});
test("damage disposal and supplier return are authorized, distinct, and atomic",()=>{
 const {db,req}=fixture();try{
  warehouseOperation(db,req);
  const d={...req,id:"d",expectedVersion:3,kind:"dispose",quantity:2,fromLocation:"WH",toLocation:null,reasonCode:"damage"};
  assert.throws(()=>warehouseOperation(db,d),/FORBIDDEN/);
  warehouseOperation(db,{...d,actorId:"m"});
  assert.equal(db.prepare("SELECT qty FROM lots").get().qty,10);
  assert.equal(db.prepare("SELECT net_cost_cents FROM waste_details").get().net_cost_cents,100);
  const r={...d,id:"r1",actorId:"m",kind:"supplier_return",quantity:3,receiptLineId:"line",reasonCode:"quality",expectedVersion:4};
  warehouseOperation(db,r);
  assert.equal(db.prepare("SELECT qty FROM lots").get().qty,7);
  assert.equal(db.prepare("SELECT kind FROM stock_events WHERE id='warehouse:r1'").get().kind,"SUPPLIER_RETURN");
  assert.equal(warehouseOperation(db,r).replayed,true);
  db.exec("CREATE TRIGGER fail_warehouse BEFORE INSERT ON integration_outbox BEGIN SELECT RAISE(ABORT,'forced'); END;");
  assert.throws(()=>warehouseOperation(db,{...r,id:"r2",quantity:1,expectedVersion:5}),/forced/);
  assert.equal(db.prepare("SELECT qty FROM lots").get().qty,7);
  assert.equal(warehouseStock(db,{actorId:"w",lotId:"l"}).locations[0].qty,3);
 }finally{db.close();}
});
test("expired lot cannot be placed on shelf",()=>{
 const {db,req}=fixture();try{
  assert.throws(()=>warehouseOperation(db,{...req,toLocation:"S1",at:"2026-12-23T08:00:00Z"}),/RESTRICTED_LOT/);
 }finally{db.close();}
});
