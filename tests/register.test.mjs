import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {provisionFromInstaller} from "../apps/runtime/setup-plan.mjs";
import {openDatabase} from "../apps/runtime/database.mjs";
import {localServer} from "../apps/runtime/local-server.mjs";

test("training register uses PIN, detects stock, posts cash/card, retries once and restricts returns",async()=>{
 const root=mkdtempSync(join(tmpdir(),"sahin-register-")),dir=join(root,"training");
 let db,server;
 try{
  provisionFromInstaller("local",dir,{
   store:{id:"training-market",name:"Training"},port:18793,training:true,register:true,allocationMode:"shelf_and_unallocated",
   ownerName:"Yönetici",ownerPin:"012345",personnel:[{name:"İpek Kaya",role:"cashier",pin:"025671"},{name:"İpek Kaya",role:"cashier",pin:"025672"}]
  });
  db=openDatabase(join(dir,"local.sqlite"),"local");
  const config=JSON.parse(readFileSync(join(dir,"config.json"),"utf8"));
  server=localServer(db,config,dir);
  await new Promise((resolve,reject)=>{server.once("error",reject);server.listen(0,"127.0.0.1",resolve);});
  const origin="http://127.0.0.1:"+server.address().port;
  const req=(name,pin,query,data)=>fetch(origin+"/app?screen=register"+(query?"&registerLookup="+query:""),{
   method:data?"POST":"GET",
   headers:{authorization:"Basic "+Buffer.from(name+":"+pin).toString("base64"),...(data?{origin,"content-type":"application/x-www-form-urlencoded"}:{})},
   ...(data?{body:new URLSearchParams(data)}:{})
  });
  const duplicate=await req("İpek Kaya (2)","025672");
  assert.match(await duplicate.text(),/data-register/);
  const cashier=(query,data)=>req("Kasa","012346",query,data);
  const warehouse=await req("Depo","012347");
  assert.equal(warehouse.status,200);
  assert.match(await warehouse.text(),/data-role="warehouse"/);
  assert.equal((await req("Depo","012347","2000000000015")).status,403);
  assert.equal(db.prepare("SELECT qty FROM lot_locations WHERE lot_id='training-milk' AND location_code='D1'").get().qty,6);
  assert.match(await (await cashier()).text(),/data-register/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM products").get().n,5);
  const [milk]=await (await cashier("2000000000015")).json();
  assert.equal(milk.id,"milk");assert.equal(milk.exact,true);
  const sale={action:"register.sale",requestId:randomUUID(),cart:JSON.stringify([{id:"milk",quantity:2,price:129,batch:"TRAINING"}]),payment:"cash",tendered:"500"};
  assert.equal((await cashier("",sale)).status,200);
  assert.equal((await cashier("",sale)).status,200);
  assert.equal(db.prepare("SELECT qty FROM lots WHERE id='training-milk'").get().qty,10);
  assert.equal(db.prepare("SELECT qty FROM lot_locations WHERE lot_id='training-milk' AND location_code='S1'").get().qty,4);
  const row=db.prepare("SELECT actor_id,payload_json FROM pos_events").get();
  assert.equal(row.actor_id,config.credentials.find(c=>c.loginName==="Kasa").actorId);
  assert.equal(JSON.parse(row.payload_json).registerPayment.change,242);
  assert.equal((await cashier("",{...sale,requestId:randomUUID(),payment:"card"})).status,400);
  assert.equal((await cashier("",{...sale,requestId:randomUUID(),payment:"card",cardConfirmed:"yes"})).status,200);
  assert.equal((await cashier("",{...sale,requestId:randomUUID(),cart:JSON.stringify([{id:"milk",quantity:900,price:129}]),tendered:200000})).status,400);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM pos_events").get().n,2);
  const allocationId=db.prepare("SELECT id FROM pos_allocations LIMIT 1").get().id;
  const ret={action:"register.return",requestId:randomUUID(),allocationId,batchCode:"TRAINING",quantity:"1"};
  assert.equal((await cashier("",ret)).status,403);
  assert.equal((await req("Yönetici","012345","",ret)).status,200);
  assert.equal(db.prepare("SELECT qty FROM lots WHERE id='training-milk'").get().qty,9);
  assert.equal(db.prepare("SELECT qty FROM stock_holds").get().qty,1);
 }finally{
  if(server)await new Promise(resolve=>server.close(resolve));
  db?.close();rmSync(root,{recursive:true,force:true});
 }
});
