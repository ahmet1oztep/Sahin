import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {configureOnline,onlineSettings,checkOnline} from "../apps/runtime/online.mjs";

test("only owner configures publication, signs with private file, and checks live publication independently",async()=>{
 const dir=mkdtempSync(join(tmpdir(),"sahin-online-")),config={};
 try{
  const ctx={storeId:"shop",actor:{id:"owner",role:"owner",active:true,storeIds:["shop"]},at:"2026-12-16T10:00:00.000Z"};
  const key="a".repeat(64);
  const data=new URLSearchParams({action:"online.save",site:"https://store.example/customer",api:"https://api.example/api/v1/stock",stockKey:key});
  assert.throws(()=>configureOnline(dir,config,{...ctx,actor:{...ctx.actor,role:"manager"}},data),/FORBIDDEN/);
  assert.equal(configureOnline(dir,config,ctx,data).status,"online_saved");
  const saved=readFileSync(join(dir,"config.json"),"utf8");
  assert.ok(!saved.includes(key));
  assert.equal(readFileSync(config.transfer.keyFile,"utf8").trim(),key);
  assert.equal(onlineSettings(config).site,"https://store.example/customer");
  const outcome=await checkOnline(config,ctx,{fetchImpl:async(url,{redirect})=>{
   assert.equal(redirect,"error");
   return url.hostname==="api.example"
    ? Response.json({service:"sahin-central",apiVersion:1})
    : Response.json({storeId:"shop",available:false,offers:[]});
  }});
  assert.deepEqual(outcome,{status:"online_reachable",onlineCheck:{published:false}});
  await assert.rejects(checkOnline(config,ctx,{fetchImpl:async()=>{throw Error("offline");}}),/ONLINE_CONNECTION_FAILED/);
  data.set("api","https://wrong.example/api/v1/stock");
  data.delete("stockKey");
  assert.throws(()=>configureOnline(dir,config,ctx,data),/ONLINE_KEY_INVALID/);
  assert.equal(configureOnline(dir,config,ctx,new URLSearchParams({action:"online.disable",confirmed:"yes"})).status,"online_disabled");
  assert.equal(config.transfer,null);
 }finally{rmSync(dir,{recursive:true,force:true});}
});
