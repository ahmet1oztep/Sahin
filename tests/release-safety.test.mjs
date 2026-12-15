import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync,existsSync,rmSync,renameSync,readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { provision } from "../apps/runtime/setup.mjs";
import { DatabaseSync } from "node:sqlite";
import { ingestPosEvent } from "../packages/storage/pos-service.mjs";
const start=fileURLToPath(new URL("../apps/runtime/start.mjs",import.meta.url));
const check=fileURLToPath(new URL("../apps/runtime/update-check.mjs",import.meta.url));
const run=(script,...args)=>spawnSync(process.execPath,[script,...args],{encoding:"utf8",timeout:30000});
test("missing configured ledger never creates a replacement database; demo refuses real data",()=>{
 const root=mkdtempSync(join(tmpdir(),"sahin-release-")),dir=join(root,"local"),db=join(dir,"local.sqlite");
 try{
  provision("local",dir,{store:{id:"actual",name:"Actual"}});
  const config=readFileSync(join(dir,"config.json"));
  const demo=run(start,"local",dir,"--demo","--check");
  assert.equal(demo.status,1);assert.match(demo.stderr,/DEMO_REQUIRES_DEMO_CONFIGURATION/);
  renameSync(db,db+".saved");
  const missing=run(start,"local",dir,"--check");
  assert.equal(missing.status,1);assert.match(missing.stderr,/DATABASE_MISSING/);
  assert.equal(existsSync(db),false);assert.deepEqual(readFileSync(join(dir,"config.json")),config);
  assert.equal(existsSync(join(dir,"runtime.lock")),false);
 }finally{rmSync(root,{recursive:true,force:true});}
});
test("offline preflight rejects older POS contracts after monetary evidence exists",()=>{
 const root=mkdtempSync(join(tmpdir(),"sahin-release-")),dir=join(root,"local");
 try{
  provision("local",dir,{store:{id:"actual",name:"Actual"},allocationMode:"shelf_and_unallocated"});
  const db=new DatabaseSync(join(dir,"local.sqlite"));
  try{
   db.exec("PRAGMA foreign_keys=ON; INSERT INTO products(id,internal_code,name_de,name_tr,price_cents) VALUES('p','I001','Milk','Milk',100); INSERT INTO lots(id,store_id,product_id,lot_code,date_kind) VALUES('l','actual','p','A','NONE'); INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('open','l','RECEIPT',3);");
   const at="2026-12-15T10:00:00Z";
   const result=ingestPosEvent(db,{actorId:"pos-terminal",storeId:"actual",sourceId:"pos-source",externalId:"sale",kind:"sale",at,occurredAt:at,lines:[{lineRef:"1",quantity:1,barcode:"I001",codeKind:"internal",batchCode:"A",grossLineCents:75,discountLineCents:25}]});
   assert.equal(result.status,"posted");
  }finally{db.close();}
  const old=run(check,"local",dir,"2","0");assert.equal(old.status,1);assert.match(old.stderr,/POS_EVIDENCE_DOWNGRADE_BLOCKED/);
  const modern=run(check,"local",dir,"2","1");assert.equal(modern.status,0,modern.stderr);
  const verify=new DatabaseSync(join(dir,"local.sqlite"),{readOnly:true});try{assert.equal(verify.prepare("SELECT qty FROM lots WHERE id='l'").get().qty,2);}finally{verify.close();}
 }finally{rmSync(root,{recursive:true,force:true});}
});
