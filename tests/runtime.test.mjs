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
