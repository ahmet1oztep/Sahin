import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { provisionFromInstaller } from "../apps/runtime/setup-plan.mjs";

test("visual installer uses real provisioning and never overwrites data",()=>{
  const root=mkdtempSync(join(tmpdir(),"sahin-gui-")),dir=join(root,"local");
  try {
    const staff=join(root,"staff.tsv");
    writeFileSync(staff,"id\trole\nworker\twarehouse\n");
    const plan={store:{id:"actual",name:"Actual"},masterFiles:{staff}};
    provisionFromInstaller("local",dir,plan);
    const before=readFileSync(join(dir,"config.json"));
    assert.throws(()=>provisionFromInstaller("local",dir,plan),/DATA_DIRECTORY_EXISTS/);
    assert.deepEqual(readFileSync(join(dir,"config.json")),before);
    const config=JSON.parse(before);
    assert.equal(config.credentials.some(c=>c.actorId==="worker"&&c.kind==="staff"),true);
    assert.equal(config.storeId,"actual");
  } finally {rmSync(root,{recursive:true,force:true});}
});
test("visual installer rejects invalid file headers and network settings without creating data",()=>{
  const root=mkdtempSync(join(tmpdir(),"sahin-gui-")),dir=join(root,"local");
  try {
    const staff=join(root,"staff.tsv");writeFileSync(staff,"wrong\n");
    const plan={store:{id:"actual",name:"Actual"},masterFiles:{staff}};
    assert.throws(()=>provisionFromInstaller("local",dir,plan),/MASTER_HEADER_MISMATCH/);
    assert.equal(existsSync(dir),false);
    assert.throws(()=>provisionFromInstaller("local",dir,{...plan,masterFiles:{},host:"0.0.0.0"}),/NETWORK_TLS_REQUIRED/);
    assert.equal(existsSync(dir),false);
  } finally {rmSync(root,{recursive:true,force:true});}
});
test("visual central setup creates separate branch keys through existing engine",()=>{
  const root=mkdtempSync(join(tmpdir(),"sahin-gui-")),dir=join(root,"central");
  try {
    provisionFromInstaller("central",dir,{stores:[{id:"a"},{id:"b"}]});
    const cfg=JSON.parse(readFileSync(join(dir,"config.json"),"utf8"));
    assert.notEqual(readFileSync(cfg.storeKeyFiles.a,"utf8"),readFileSync(cfg.storeKeyFiles.b,"utf8"));
  } finally {rmSync(root,{recursive:true,force:true});}
});

test("actual JSON stdin bridge distinguishes missing fields from process warnings",async()=>{
 const {spawnSync}=await import("node:child_process");
 const {fileURLToPath}=await import("node:url");
 const script=fileURLToPath(new URL("../apps/runtime/setup-bridge.mjs",import.meta.url));
 const root=mkdtempSync(join(tmpdir(),"sahin-bridge-")),dir=join(root,"local");
 try{
  const plan={store:{id:"",name:"",timezone:"Europe/Berlin"},host:"127.0.0.1",port:"8781",tlsKey:"",tlsCert:"",uiOrigin:"",ownerId:"owner",posId:"pos-terminal",sourceId:"pos-source",transferEndpoint:"",stockKeyPath:"",masterFiles:{staff:"",suppliers:"",locations:"",products:""}};
  const run=p=>spawnSync(process.execPath,[script,"local",dir],{input:JSON.stringify(p),encoding:"utf8"});
  const bad=run(plan);assert.equal(bad.status,1);assert.match(bad.stdout,/^KURULUM_ERROR INVALID_ID/m);assert.equal(existsSync(dir),false);
  plan.store={id:"pilot01",name:"Şahin Test",timezone:"Europe/Berlin"};
  const good=run(plan);assert.equal(good.status,0,good.stderr);assert.match(good.stdout,/KURULUM_OK/);
  assert.equal(JSON.parse(readFileSync(join(dir,"config.json"),"utf8")).storeId,"pilot01");
 }finally{rmSync(root,{recursive:true,force:true});}
});
