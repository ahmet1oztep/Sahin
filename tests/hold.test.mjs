import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { holdOperation } from "../packages/storage/hold-service.mjs";
import { warehouseOperation } from "../packages/storage/warehouse-service.mjs";
import { managementReport } from "../packages/domain/management.mjs";
import { isOfferVisible } from "../packages/domain/campaigns.mjs";
const at="2026-12-15T08:00:00Z";
test("quarantine reserves physical stock, blocks sale allocation, and release/disposal are authorized",()=>{
 const db=new DatabaseSync(":memory:");
 try{
 for(const f of ["schema.sql","management-schema.sql","governance-schema.sql","warehouse-schema.sql"])db.exec(readFileSync(new URL("../packages/storage/"+f,import.meta.url),"utf8"));
 db.exec(`INSERT INTO stores(id,name) VALUES('s','Store');
 INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200);
 INSERT INTO staff(id,role) VALUES('w','warehouse'),('m','manager');
 INSERT INTO staff_stores VALUES('w','s'),('m','s');
 INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('l','s','p','A','USE','2026-12-22');
 INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('opening','l','RECEIPT',120);
 INSERT INTO store_locations(store_id,code,kind) VALUES('s','S1','shelf');`);
 const req={id:"h1",actorId:"w",lotId:"l",kind:"hold",quantity:20,reasonCode:"damage",expectedVersion:2,at};
 assert.equal(holdOperation(db,req).heldQty,20);
 assert.equal(holdOperation(db,req).replayed,true);
 const row=db.prepare("SELECT * FROM stock_lot_snapshot").get();
 const lot={id:"l",storeId:"s",productId:"p",qty:row.qty,heldQty:row.held_qty,dateKind:"USE",expiryDate:"2026-12-22"};
 const [report]=managementReport({products:[{id:"p",priceCents:200}],lots:[lot],history:[],asOf:"2026-12-15"});
 assert.equal(report.available,100);assert.equal(report.held,20);
 assert.equal(isOfferVisible({status:"published",lotId:"l",storeId:"s"},{...lot,heldQty:120},"2026-12-15"),false);
 assert.throws(()=>warehouseOperation(db,{id:"move",actorId:"w",lotId:"l",kind:"move",quantity:101,toLocation:"S1",reasonCode:"putaway",expectedVersion:3,at}),/INSUFFICIENT/);
 const release={...req,id:"rel",kind:"release",holdId:"h1",quantity:5,reasonCode:"verified_safe",expectedVersion:3};
 assert.throws(()=>holdOperation(db,release),/FORBIDDEN/);
 assert.equal(holdOperation(db,{...release,actorId:"m"}).heldQty,15);
 assert.equal(holdOperation(db,{...req,id:"dispose",kind:"dispose",holdId:"h1",quantity:15,actorId:"m",expectedVersion:4}).heldQty,0);
 assert.equal(db.prepare("SELECT qty FROM lots").get().qty,105);
 }finally{db.close();}
});
