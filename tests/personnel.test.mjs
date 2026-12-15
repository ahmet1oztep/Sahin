import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {provisionFromInstaller} from "../apps/runtime/setup-plan.mjs";
import {openDatabase} from "../apps/runtime/database.mjs";
import {localServer} from "../apps/runtime/local-server.mjs";
import {passwordRecord,verifyPassword,credentialMatches} from "../apps/runtime/passwords.mjs";
test("password record and expiry: no plaintext, old Basic token cannot bypass password",()=>{
 const password="Correct-long-pass-21!",record=passwordRecord(password);
 assert.equal(verifyPassword(password,record),true);assert.equal(verifyPassword("Different-long-pass",record),false);
 assert.doesNotMatch(JSON.stringify(record),/Correct/);
 assert.equal(credentialMatches({kind:"staff",password:record,activationUntil:10},password,10),false);
 assert.equal(credentialMatches({kind:"staff",password:record,token:"z".repeat(64)},"z".repeat(64)),false);
});
test("real HTTP personnel activation, own password, role scope, disabled access and persistence",async()=>{
 const root=mkdtempSync(join(tmpdir(),"sahin-personnel-")),dir=join(root,"market"),ownerPassword="062751";
 let db,server;
 try{
  provisionFromInstaller("local",dir,{store:{id:"actual",name:"Actual"},ownerId:"owner",ownerName:"Ahmet Yönetici",ownerPin:ownerPassword});
  const cfg=JSON.parse(readFileSync(join(dir,"config.json"),"utf8"));
  assert.doesNotMatch(JSON.stringify(cfg),/062751/);
  db=openDatabase(join(dir,"local.sqlite"),"local");server=localServer(db,cfg,dir);
  await new Promise((r,j)=>{server.once("error",j);server.listen(0,"127.0.0.1",r);});
  const origin="http://127.0.0.1:"+server.address().port;
  const req=(id,pwd,data=null,screen="personnel",same=true)=>fetch(origin+"/app?screen="+screen,{method:data?"POST":"GET",headers:{authorization:"Basic "+Buffer.from(id+":"+pwd).toString("base64"),...(data?{origin:same?origin:"https://example.com","content-type":"application/x-www-form-urlencoded"}:{})},...(data?{body:new URLSearchParams(data)}:{})});
  const page=await req("Ahmet Yönetici",ownerPassword);assert.equal(page.status,200);
  assert.equal(page.headers.get("referrer-policy"),"same-origin");
  const old="z".repeat(64);
  assert.equal((await req("Ahmet Yönetici",old)).status,401);
  const add={action:"personnel.manage",operation:"add",actorId:"P12345678",name:"Worker",role:"warehouse"};
  assert.equal((await req("Ahmet Yönetici",ownerPassword,add,"personnel",false)).status,403);
  for(const invalidOrigin of [null,"null"]){
   const headers={authorization:"Basic "+Buffer.from("Ahmet Yönetici:"+ownerPassword).toString("base64"),"content-type":"application/x-www-form-urlencoded"};
   if(invalidOrigin!==null)headers.origin=invalidOrigin;
   const rejected=await fetch(origin+"/app?screen=personnel",{method:"POST",headers,body:new URLSearchParams(add)});
   assert.equal(rejected.status,403);assert.match(await rejected.text(),/REQUEST_ORIGIN/);
   assert.equal(cfg.credentials.some(c=>c.actorId===add.actorId),false);
  }
  let r=await req("Ahmet Yönetici",ownerPassword,add);assert.equal(r.status,200);
  const code=cfg.credentials.find(c=>c.actorId===add.actorId);
  const html=await r.text(),activation=html.match(/Geçici PIN: <b>([0-9]{6})<\/b>/)?.[1];
  assert.ok(activation);assert.equal(verifyPassword(activation,code.password),true);
  assert.doesNotMatch(readFileSync(join(dir,"config.json"),"utf8"),new RegExp(activation));
  assert.equal((await req(add.name,activation,{action:"personnel.manage",operation:"add",actorId:"other",role:"warehouse",name:"Other"})).status,400);
  const newPass=activation==="069517"?"437215":"069517";
  r=await req(add.name,activation,{action:"password.change",password:newPass,confirm:newPass});assert.equal(r.status,200);
  assert.equal((await req(add.name,activation)).status,401);
  assert.equal((await req(add.name,newPass,null,"stock")).status,200);
  assert.equal((await req(add.name,newPass,{...add,actorId:"P87654321"})).status,403);
  r=await req("Ahmet Yönetici",ownerPassword,{action:"personnel.manage",operation:"disable",actorId:add.actorId});assert.equal(r.status,200);
  assert.equal((await req(add.name,newPass)).status,403);
  assert.equal((await req("Ahmet Yönetici",ownerPassword,{action:"personnel.manage",operation:"reset",actorId:"pos-terminal"})).status,403);
  assert.equal((await req("Ahmet Yönetici",ownerPassword,{...add,actorId:"P22222222",role:"owner"})).status,400);
  assert.equal((await req("Ahmet Yönetici",ownerPassword,{...add,actorId:"P22222223",name:"Worker",pin:"390085"})).status,200);
  assert.equal((await req("Worker (2)","390085",null,"stock")).status,200);
  assert.equal((await req("P22222223","390085",null,"stock")).status,401);
  assert.ok(db.prepare("SELECT COUNT(*) n FROM audit_events WHERE action='users.manage'").get().n>=3);
  const persisted=JSON.parse(readFileSync(join(dir,"config.json"),"utf8"));
  assert.equal(credentialMatches(persisted.credentials.find(c=>c.actorId===add.actorId),newPass),true);
 }finally{if(server)await new Promise(r=>server.close(r));db?.close();rmSync(root,{recursive:true,force:true});}
});
