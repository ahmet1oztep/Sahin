import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { loadCentralSchema,acceptStockSnapshot } from "../packages/storage/central-snapshot-service.mjs";
import { prepareExpiryCampaign,approveExpiryCampaign,confirmExpiryPrice,cancelExpiryCampaign } from "../packages/storage/expiry-campaign-service.mjs";
import { recordPosCheckpoint } from "../packages/storage/pos-integrity.mjs";
import { exportStockSnapshot } from "../packages/storage/stock-export-service.mjs";
import { signSnapshot } from "../packages/integration/snapshot-signature.mjs";
import { publicOffers } from "../packages/storage/public-offers.mjs";
const at="2026-12-15T10:00:00Z",key=Buffer.alloc(32,5);
function fixture(){
 const db=new DatabaseSync(":memory:"),central=new DatabaseSync(":memory:");loadSchema(db);loadCentralSchema(central);
 db.exec(`INSERT INTO stores(id,name) VALUES('s','Store');
 INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200);
 INSERT INTO staff(id,role) VALUES('m','manager'),('c','cashier');
 INSERT INTO staff_stores VALUES('m','s'),('c','s');
 INSERT INTO pos_sources VALUES('s','pos1','shelf_and_unallocated',1);
 INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('l','s','p','A','USE','2026-12-17');
 INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e','l','RECEIPT',10);
 INSERT INTO lot_costs VALUES('l',100,700);
 INSERT INTO store_campaign_policy VALUES('s','automatic',30,0);`);
 central.exec("INSERT INTO central_stores(id,timezone) VALUES('s','Europe/Berlin')");
 recordPosCheckpoint(db,{id:"cp",actorId:"c",storeId:"s",sourceId:"pos1",throughSequence:0,at});
 return {db,central,r:{actorId:"m",storeId:"s",lotId:"l",at}};
}
function send(db,central,r){const {json}=exportStockSnapshot(db,r);return acceptStockSnapshot(central,{json,signature:signSnapshot(json,key)},{storeId:r.storeId,key,receivedAt:r.at});}
test("automatic approval alone does not publish; confirmed price publishes and stale/changed data hides",()=>{
 const {db,central,r}=fixture();try{
 const c=prepareExpiryCampaign(db,r);assert.equal(c.status,"approved");assert.equal(c.percent,30);
 send(db,central,r);assert.equal(publicOffers(central,r).offers.length,0);
 const p={...r,campaignId:c.id,confirmedPriceCents:140,confirmedBatchCode:"A",priceAvailableInStore:true};
 assert.throws(()=>confirmExpiryPrice(db,{...p,priceAvailableInStore:false}),/PRICE_CONFIRMATION_REQUIRED/);
 assert.equal(confirmExpiryPrice(db,p).status,"published");
 send(db,central,r);assert.equal(publicOffers(central,r).offers[0].priceCents,140);
 assert.equal(publicOffers(central,{...r,at:"2026-12-15T10:05:00Z"}).offers.length,0);
 db.exec("UPDATE products SET price_cents=220 WHERE id='p'");
 send(db,central,r);assert.equal(publicOffers(central,r).offers.length,0);
 db.exec("UPDATE products SET price_cents=200 WHERE id='p'");
 send(db,central,r);assert.equal(publicOffers(central,r).offers.length,0);
 const replacement=prepareExpiryCampaign(db,r);assert.notEqual(replacement.id,c.id);assert.equal(replacement.status,"approved");
 confirmExpiryPrice(db,{...p,campaignId:replacement.id});send(db,central,r);assert.equal(publicOffers(central,r).offers.length,1);
 }finally{db.close();central.close();}
});
test("manual policy requires approval; cancellation propagates on next snapshot",()=>{
 const {db,central,r}=fixture();try{
 db.exec("UPDATE store_campaign_policy SET mode='manual'");
 const c=prepareExpiryCampaign(db,r);assert.equal(c.status,"pending");
 const p={...r,campaignId:c.id,confirmedPriceCents:140,confirmedBatchCode:"A",priceAvailableInStore:true};
 assert.throws(()=>confirmExpiryPrice(db,p),/NOT_PUBLISHABLE/);
 approveExpiryCampaign(db,p);confirmExpiryPrice(db,p);send(db,central,r);
 assert.equal(publicOffers(central,r).offers.length,1);
 cancelExpiryCampaign(db,p);send(db,central,r);assert.equal(publicOffers(central,r).offers.length,0);
 }finally{db.close();central.close();}
});
