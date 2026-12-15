import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { loadCentralSchema,acceptStockSnapshot,currentStockSnapshot } from "../packages/storage/central-snapshot-service.mjs";
import { queueStockTransfer,deliverLatestStock,dailyStockFile } from "../packages/storage/stock-transfer-service.mjs";
import { recordPosCheckpoint } from "../packages/storage/pos-integrity.mjs";
const key=Buffer.alloc(32,3),at="2026-12-15T10:00:00Z";
test("transfer survives failed send, retries exact payload and archives daily CSV",async()=>{
 const db=new DatabaseSync(":memory:"),central=new DatabaseSync(":memory:");try{
 loadSchema(db);loadCentralSchema(central);
 db.exec("INSERT INTO stores(id,name) VALUES('s','Store'); INSERT INTO staff(id,role) VALUES('m','manager'),('c','cashier'); INSERT INTO staff_stores VALUES('m','s'),('c','s'); INSERT INTO pos_sources VALUES('s','pos1','shelf_only',1);");
 central.exec("INSERT INTO central_stores(id,timezone) VALUES('s','Europe/Berlin')");
 recordPosCheckpoint(db,{id:"cp",actorId:"c",storeId:"s",sourceId:"pos1",throughSequence:0,at});
 const r={actorId:"m",storeId:"s",at};
 assert.equal(queueStockTransfer(db,r).revision,1);
 const fail=await deliverLatestStock(db,r,{key,send:async()=>{throw Error("offline");}});
 assert.equal(fail.status,"retry");
 const early={...r,at:"2026-12-15T10:00:01Z"};
 queueStockTransfer(db,early);
 assert.equal((await deliverLatestStock(db,early,{key,send:async()=>{throw Error("must not send");}})).status,"idle");
 const next={...r,at:fail.nextAt};
 const send=async body=>acceptStockSnapshot(central,body,{storeId:"s",key,receivedAt:next.at});
 let release;const blocked=new Promise(resolve=>{release=resolve;});
 const first=deliverLatestStock(db,next,{key,send:async body=>{await blocked;return send(body);}});
 assert.equal((await deliverLatestStock(db,next,{key,send})).status,"idle");
 release();assert.equal((await first).status,"sent");
 assert.equal((await deliverLatestStock(db,next,{key,send})).status,"idle");
 assert.equal(currentStockSnapshot(central,{storeId:"s",at:next.at}).ready,true);
 assert.match(dailyStockFile(db,{...r,businessDate:"2026-12-15"}).csv,/storeId/);
 const later={...r,at:"2026-12-15T10:06:00Z"};
 queueStockTransfer(db,later);
 assert.equal((await deliverLatestStock(db,later,{key,send:async body=>acceptStockSnapshot(central,body,{storeId:"s",key,receivedAt:later.at})})).status,"sent");
 assert.equal(currentStockSnapshot(central,{storeId:"s",at:later.at}).ready,false);
 }finally{db.close();central.close();}
});

test("older superseded payloads are compacted without losing delivery journal",()=>{
 const db=new DatabaseSync(":memory:");try{
 loadSchema(db);db.exec("INSERT INTO stores(id,name) VALUES('s','Store'); INSERT INTO staff(id,role) VALUES('m','manager'); INSERT INTO staff_stores VALUES('m','s');");
 for(let i=0;i<12;i++)queueStockTransfer(db,{actorId:"m",storeId:"s",at:new Date(Date.parse(at)+i*1000).toISOString()});
 assert.equal(db.prepare("SELECT COUNT(*) n FROM stock_transfers").get().n,12);
 assert.equal(db.prepare("SELECT COUNT(json) n FROM stock_transfers").get().n,10);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM stock_transfer_state WHERE state='pending'").get().n,1);
 }finally{db.close();}
});
