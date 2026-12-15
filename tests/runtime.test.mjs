import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { loadCentralSchema } from "../packages/storage/central-snapshot-service.mjs";
import { localServer } from "../apps/runtime/local-server.mjs";
import { centralServer } from "../apps/runtime/central-server.mjs";
const token="x".repeat(64);
const listen=async s=>{await new Promise((resolve,reject)=>{s.once("error",reject);s.listen(0,"127.0.0.1",resolve);});return "http://127.0.0.1:"+s.address().port;};
const close=s=>new Promise(r=>s.close(r));
test("runtime local authentication, role scope, and central public health",async()=>{
 const db=new DatabaseSync(":memory:"),cdb=new DatabaseSync(":memory:");loadSchema(db);loadCentralSchema(cdb);
 db.exec("INSERT INTO stores(id,name) VALUES('s','Store'); INSERT INTO staff(id,role) VALUES('w','warehouse'); INSERT INTO staff_stores VALUES('w','s');");
 const cfg={storeId:"s",credentials:[{kind:"staff",actorId:"w",token}]};
 const local=localServer(db,cfg),central=centralServer(cdb,{});
 try{
 const a=await listen(local),b=await listen(central);
 assert.equal((await (await fetch(a+"/health")).json()).service,"sahin-local");
 const req={method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({action:"stock.export",data:{actorId:"manager"}})};
 assert.equal((await fetch(a+"/api/v1/action",req)).status,401);
 assert.equal((await fetch(a+"/api/v1/action",{...req,headers:{...req.headers,authorization:"Bearer "+token}})).status,403);
 assert.equal((await (await fetch(b+"/health")).json()).service,"sahin-central");
 assert.equal((await (await fetch(b+"/api/v1/offers?store=s")).json()).offers.length,0);
 assert.throws(()=>localServer(db,{...cfg,host:"0.0.0.0"}),/NETWORK_TLS_REQUIRED/);
 }finally{await close(local);await close(central);db.close();cdb.close();}
});

test("real local UI uses scoped SQLite and staff credentials; mutations enforce CSRF and roles",async()=>{
 const db=new DatabaseSync(":memory:");loadSchema(db);
 db.exec("INSERT INTO stores(id,name) VALUES('s','Actual store'); INSERT INTO staff(id,role) VALUES('w','warehouse'),('m','manager'),('c','cashier'); INSERT INTO staff_stores VALUES('w','s'),('m','s'),('c','s');");
 const cfg={storeId:"s",credentials:[{kind:"staff",actorId:"w",token},{kind:"staff",actorId:"m",token:"m".repeat(64)},{kind:"pos",actorId:"c",sourceId:"pos",token:"c".repeat(64)}]};
 const local=localServer(db,cfg);
 try{
  const a=await listen(local),auth=(id,p)=>"Basic "+Buffer.from(id+":"+p).toString("base64"),h={authorization:auth("w",token)};
  assert.equal((await fetch(a+"/app")).status,401);
  assert.equal((await fetch(a+"/app",{headers:{authorization:auth("c","c".repeat(64))}})).status,401);
  const warehouse=await fetch(a+"/app?screen=tasks",{headers:h});assert.equal(warehouse.status,200);
  const html=await warehouse.text();assert.match(html,/Actual store/);assert.match(html,/data-role="warehouse"/);assert.doesNotMatch(html,/4000000000013|DEMO-01|A-2601/);
  const manager=await fetch(a+"/app?screen=campaigns",{headers:{authorization:auth("m","m".repeat(64))}});assert.equal(manager.status,200);assert.match(await manager.text(),/Kampanyalar/);
  const form={method:"POST",headers:{...h,"content-type":"application/x-www-form-urlencoded"},body:"action=campaign.cancel&campaignId=missing"};
  assert.equal((await fetch(a+"/app",form)).status,403);
  assert.equal((await fetch(a+"/app",{...form,headers:{...form.headers,origin:a}})).status,403);
  assert.equal((await fetch(a+"/app",{...form,headers:{...form.headers,origin:"https://evil.test"}})).status,403);
 }finally{await close(local);db.close();}
});

test("central live customer page fails closed, never renders demo prices or developer controls",async()=>{
 const db=new DatabaseSync(":memory:");loadCentralSchema(db);
 db.exec("INSERT INTO central_stores(id,timezone) VALUES('s','Europe/Berlin');");
 const server=centralServer(db,{});
 try{const a=await listen(server);const r=await fetch(a+"/customer?store=s");assert.equal(r.status,200);const html=await r.text();assert.match(html,/Güncel veri gelene kadar teklif gösterilmiyor/);assert.doesNotMatch(html,/class="offer-card"|class="fan-item"|src="\/preview-ui.js"|Fiyatlar örnektir|Berlin<\/b>/);assert.match(html,/store=s/);assert.equal((await fetch(a+"/images/products/unknown.jpg")).status,404);}finally{await close(server);db.close();}
});
