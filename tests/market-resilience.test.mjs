// File-backed concurrent processes and abrupt termination recovery.
import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { Worker } from "node:worker_threads";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { ingestPosEvent } from "../packages/storage/pos-service.mjs";
const at="2026-12-15T10:00:00Z";
const event={actorId:"c",storeId:"s",sourceId:"pos1",externalId:"same",sequence:1,kind:"sale",occurredAt:at,at,lines:[{lineRef:"1",barcode:"4006381333931",batchCode:"A",quantity:3}]};
function fixture(path){
 const db=new DatabaseSync(path);loadSchema(db);db.exec(`PRAGMA journal_mode=WAL;
 INSERT INTO stores(id,name) VALUES('s','Store');
 INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200);
 INSERT INTO staff(id,role) VALUES('c','cashier'); INSERT INTO staff_stores VALUES('c','s');
 INSERT INTO pos_sources VALUES('s','pos1','shelf_and_unallocated',1);
 INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('l','s','p','A','USE','2026-12-17');
 INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('opening','l','RECEIPT',10);`);return db;
}
function worker(path,r,barrier){
 const source=`const {workerData,parentPort}=require("node:worker_threads");const {DatabaseSync}=require("node:sqlite");
 (async()=>{const {ingestPosEvent}=await import(workerData.module);const db=new DatabaseSync(workerData.path);const a=new Int32Array(workerData.barrier);Atomics.add(a,0,1);Atomics.notify(a,0);while(Atomics.load(a,0)<2){const n=Atomics.load(a,0);if(n<2)Atomics.wait(a,0,n,5000);}try{parentPort.postMessage(ingestPosEvent(db,workerData.r));}finally{db.close();}})().catch(e=>{throw e;});`;
 return new Promise((resolve,reject)=>{const w=new Worker(source,{eval:true,workerData:{path,r,barrier,module:new URL("../packages/storage/pos-service.mjs",import.meta.url).href}});let result;w.on("message",v=>{result=v;});w.on("error",reject);w.on("exit",c=>c===0?resolve(result):reject(Error("worker exit "+c)));});
}
test("two concurrent POS workers deduplicate and competing sales cannot oversell",{timeout:30000},async t=>{
 const dir=mkdtempSync(join(tmpdir(),"sahin-concurrent-"));let db;
 try{
 const path=join(dir,"db.sqlite");db=fixture(path);
 const gate=new SharedArrayBuffer(4);
 const results=await Promise.all([worker(path,event,gate),worker(path,event,gate)]);
 assert.equal(results.filter(r=>r.replayed).length,1);assert.ok(results.every(r=>r.status==="posted"));
 assert.equal(db.prepare("SELECT qty FROM lots").get().qty,7);
 const gate2=new SharedArrayBuffer(4);
 const r=await Promise.all([worker(path,{...event,externalId:"a",sequence:2,lines:[{...event.lines[0],quantity:5}]},gate2),worker(path,{...event,externalId:"b",sequence:3,lines:[{...event.lines[0],quantity:5}]},gate2)]);
 assert.equal(r.filter(x=>x.status==="posted").length,1);assert.equal(r.filter(x=>x.status==="review").length,1);
 assert.equal(db.prepare("SELECT qty FROM lots").get().qty,2);
 assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
 t.diagnostic("Concurrent duplicate posted once; competing 5+5 sales with stock 7: one posted, one review, balance 2.");
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
test("abrupt process exit rolls back uncommitted movement; committed replay survives restart",{timeout:30000},t=>{
 const dir=mkdtempSync(join(tmpdir(),"sahin-crash-"));let db;
 try{
 const path=join(dir,"db.sqlite");db=fixture(path);db.close();db=null;
 const crash=spawnSync(process.execPath,["-e",`const {DatabaseSync}=require("node:sqlite");const d=new DatabaseSync(process.argv[1]);d.exec("PRAGMA foreign_keys=ON; BEGIN IMMEDIATE; INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('unfinished','l','SALE',-4)");process.exit(73);`,path],{encoding:"utf8",timeout:10000});
 assert.equal(crash.status,73);
 db=new DatabaseSync(path);assert.equal(db.prepare("SELECT qty FROM lots").get().qty,10);
 assert.equal(db.prepare("SELECT COUNT(*) n FROM stock_events WHERE id='unfinished'").get().n,0);
 assert.equal(ingestPosEvent(db,event).status,"posted");db.close();db=new DatabaseSync(path);
 assert.equal(ingestPosEvent(db,event).replayed,true);assert.equal(db.prepare("SELECT qty FROM lots").get().qty,7);
 assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
 t.diagnostic("Uncommitted process exit rolled back; committed sale replay survived database reopen.");
 }finally{db?.close();rmSync(dir,{recursive:true,force:true});}
});
