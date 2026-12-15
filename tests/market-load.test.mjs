// Synthetic capacity test, not a production hardware benchmark.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { performance } from "node:perf_hooks";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { ingestPosEvent } from "../packages/storage/pos-service.mjs";
import { recordPosCheckpoint } from "../packages/storage/pos-integrity.mjs";
import { exportStockSnapshot } from "../packages/storage/stock-export-service.mjs";
import { loadCentralSchema,acceptStockSnapshot } from "../packages/storage/central-snapshot-service.mjs";
import { signSnapshot } from "../packages/integration/snapshot-signature.mjs";
import { publicOffers } from "../packages/storage/public-offers.mjs";
import { queueOfferNotifications,nextOfferNotification,recordNotificationResult } from "../packages/storage/offer-notifications.mjs";
const at="2026-12-15T10:00:00Z",key=Buffer.alloc(32,6);
const elapsed=t=>Math.round(performance.now()-t);
test("5000 products, 1000 other-store lots, 250-line POS and 20000 notification jobs",{timeout:120000},t=>{
 const db=new DatabaseSync(":memory:"),central=new DatabaseSync(":memory:");
 try{
  loadSchema(db);loadCentralSchema(central);
  db.exec(`INSERT INTO stores(id,name) VALUES('s','Store'),('x','Other');
 INSERT INTO staff(id,role) VALUES('m','manager'),('c','cashier');
 INSERT INTO staff_stores VALUES('m','s'),('c','s');
 INSERT INTO pos_sources VALUES('s','pos1','shelf_and_unallocated',1);
 INSERT INTO store_campaign_policy VALUES('s','automatic',30,0);`);
  let start=performance.now();
  db.exec("BEGIN");
  const product=db.prepare("INSERT INTO products(id,internal_code,name_de,name_tr,price_cents) VALUES(?,?,?,?,200)");
  const lot=db.prepare("INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES(?,?,?,'A','USE','2026-12-17')");
  const event=db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta,created_at) VALUES(?,?,'RECEIPT',100,?)");
  for(let i=0;i<5000;i++){product.run("p"+i,"SKU"+i,"Product "+i,"Ürün "+i);lot.run("l"+i,"s","p"+i);event.run("e"+i,"l"+i,at);}
  for(let i=0;i<1000;i++){lot.run("x"+i,"x","p"+i);event.run("xe"+i,"x"+i,at);}
  const cost=db.prepare("INSERT INTO lot_costs VALUES(?,100,700)");
  const campaign=db.prepare("INSERT INTO campaigns(id,store_id,lot_id,percent,base_price_cents,discounted_price_cents,status,approval_mode,proposed_by,approved_by,published_by,proposed_on,published_on,net_cost_cents,vat_basis_points) VALUES(?,'s',?,30,200,140,'published','policy','m','m','m','2026-12-15','2026-12-15',100,700)");
  const confirm=db.prepare("INSERT INTO campaign_price_confirmations VALUES(?,140,'m',?)");
  for(let i=0;i<40;i++){cost.run("l"+i);campaign.run("c"+i,"l"+i);confirm.run("c"+i,at);}
  db.exec("COMMIT");
  t.diagnostic("METRIC seed_6000_lots_ms="+elapsed(start));
  const req={actorId:"c",storeId:"s",sourceId:"pos1",externalId:"big",sequence:1,kind:"sale",occurredAt:at,at,lines:Array.from({length:250},(_,i)=>({lineRef:"line"+i,barcode:"SKU"+i,codeKind:"internal",batchCode:"A",quantity:1}))};
  start=performance.now();assert.equal(ingestPosEvent(db,req).status,"posted");t.diagnostic("METRIC pos_250_lines_ms="+elapsed(start));
  assert.equal(ingestPosEvent(db,req).replayed,true);
  assert.equal(db.prepare("SELECT SUM(qty) n FROM lots WHERE store_id='s'").get().n,499750);
  assert.equal(db.prepare("SELECT SUM(qty) n FROM lots WHERE store_id='x'").get().n,100000);
  recordPosCheckpoint(db,{id:"cp",actorId:"c",storeId:"s",sourceId:"pos1",throughSequence:1,at});
  start=performance.now();const e=exportStockSnapshot(db,{actorId:"m",storeId:"s",at});t.diagnostic("METRIC export_5000_rows_ms="+elapsed(start));
  assert.equal(e.snapshot.rows.length,5000);assert.equal(e.snapshot.rows.filter(r=>r.offer).length,40);
  assert.equal(e.snapshot.publicationReady,true);t.diagnostic("METRIC snapshot_bytes="+Buffer.byteLength(e.json));
  central.exec("INSERT INTO central_stores(id,timezone) VALUES('s','Europe/Berlin')");
  start=performance.now();acceptStockSnapshot(central,{json:e.json,signature:signSnapshot(e.json,key)},{storeId:"s",key,receivedAt:at});t.diagnostic("METRIC central_accept_ms="+elapsed(start));
  const sub=central.prepare("INSERT INTO offer_subscriptions VALUES(?,'s','de',1,1,?)");
  central.exec("BEGIN");for(let i=0;i<500;i++)sub.run("u"+i,at);central.exec("COMMIT");
  start=performance.now();assert.equal(publicOffers(central,{storeId:"s",at}).offers.length,40);t.diagnostic("METRIC public_40_offers_ms="+elapsed(start));
  start=performance.now();assert.equal(queueOfferNotifications(central,{storeId:"s",at}).added,20000);t.diagnostic("METRIC queue_20000_ms="+elapsed(start));
  start=performance.now();assert.equal(queueOfferNotifications(central,{storeId:"s",at}).added,0);t.diagnostic("METRIC repeat_queue_20000_ms="+elapsed(start));
  start=performance.now();for(let i=0;i<20;i++){const n=nextOfferNotification(central,{at});assert.ok(n);assert.equal(recordNotificationResult(central,{id:n.id,claimToken:n.claimToken,at,accepted:true}).state,"sent");}
  t.diagnostic("METRIC claim_ack_20_ms="+elapsed(start));
  assert.equal(central.prepare("SELECT COUNT(*) n FROM offer_notifications WHERE state='sent'").get().n,20);
  assert.equal(central.prepare("SELECT COUNT(*) n FROM offer_notifications").get().n,20000);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM lots l WHERE l.qty!=(SELECT SUM(delta) FROM stock_events WHERE lot_id=l.id)").get().n,0);
  const plan=db.prepare("EXPLAIN QUERY PLAN SELECT SUM(delta) FROM stock_events WHERE lot_id=?").all("l0").map(r=>r.detail).join(";");
  t.diagnostic("METRIC ledger_query_plan="+plan);assert.match(plan,/SEARCH stock_events USING COVERING INDEX stock_events_lot_delta/);
 }finally{central.close();db.close();}
});
