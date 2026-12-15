import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { provision } from "../apps/runtime/setup.mjs";

const script=fileURLToPath(new URL("../apps/runtime/update-check.mjs",import.meta.url));
test("update preflight refuses schema downgrade and active runtime without overwriting inventory",()=>{
 const root=mkdtempSync(join(tmpdir(),"sahin-update-")),dir=join(root,"local");
 try{
  provision("local",dir,{store:{id:"actual",name:"Actual"}});
  const run=()=>spawnSync(process.execPath,[script,"local",dir,"2"],{encoding:"utf8"});
  const cfg=readFileSync(join(dir,"config.json"));
  const ok=run();assert.equal(ok.status,0,ok.stderr);assert.match(ok.stdout,/UPDATE_CHECK_OK/);
  const db=new DatabaseSync(join(dir,"local.sqlite"));db.exec("PRAGMA user_version=3");db.close();
  const mismatch=run();assert.equal(mismatch.status,1);assert.match(mismatch.stderr,/UPDATE_SCHEMA_MISMATCH/);
  const after=new DatabaseSync(join(dir,"local.sqlite"));assert.equal(after.prepare("PRAGMA user_version").get().user_version,3);assert.equal(after.prepare("SELECT name FROM stores").get().name,"Actual");after.close();
  writeFileSync(join(dir,"runtime.lock"),"100");const locked=run();assert.equal(locked.status,1);assert.match(locked.stderr,/RUNTIME_LOCK_REVIEW/);
  assert.deepEqual(readFileSync(join(dir,"config.json")),cfg);
 }finally{rmSync(root,{recursive:true,force:true});}
});
