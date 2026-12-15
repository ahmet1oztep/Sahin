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

test("authenticated real browser receipt and count forms persist stock through existing engines",async()=>{
 const db=new DatabaseSync(":memory:");loadSchema(db);
 db.exec("INSERT INTO stores(id,name) VALUES('s','Store'); INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200); INSERT INTO receiving_profiles(product_id,date_kind,case_gtin,units_per_case,vat_basis_points) VALUES('p','USE','14006381333938',12,700); INSERT INTO suppliers VALUES('sup','Supplier'); INSERT INTO staff(id,role) VALUES('w','warehouse'),('m','manager'); INSERT INTO staff_stores VALUES('w','s'),('m','s'); INSERT INTO store_locations(store_id,code,kind) VALUES('s','WH','warehouse');");
 const cfg={storeId:"s",credentials:[{kind:"staff",actorId:"w",token},{kind:"staff",actorId:"m",token:"m".repeat(64)}]},local=localServer(db,cfg);
 try{
  const a=await listen(local),post=(role,screen,data)=>fetch(a+"/app?screen="+screen,{method:"POST",headers:{authorization:"Basic "+Buffer.from(role+":"+(role==="m"?"m".repeat(64):token)).toString("base64"),origin:a,"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams(data)});
  const draft={supplierId:"sup",externalRef:"ACTUAL-1",raw:"EAN;Menge;Einheit\n4006381333931;12;Stück"};
  let r=await post("w","receipts",{action:"receipt.preview",...draft});assert.equal(r.status,200);const html=await r.text();const match=html.match(/name="token" value="([a-f0-9]{64})"/);assert.ok(match);assert.equal(db.prepare("SELECT COUNT(*) n FROM receipts").get().n,0);
  r=await post("w","receipts",{action:"receipt.import",...draft,token:match[1],confirmed:"yes"});assert.equal(r.status,200);
  const receipt=db.prepare("SELECT * FROM receipts").get(),line=db.prepare("SELECT * FROM receipt_lines").get();
  const future=new Date(Date.now()+14*86400000).toISOString().slice(0,10);
  r=await post("w","receipts",{action:"receipt.post",receiptId:receipt.id,lineId:line.id,receiptVersion:receipt.version,lineVersion:line.version,barcode:"4006381333931",quantity:12,batchCode:"ACTUAL-B",expiryDate:future,dateConfirmed:"yes",netCostCents:100});assert.equal(r.status,200);
  let lot=db.prepare("SELECT * FROM lots").get();assert.equal(lot.qty,12);
  r=await post("w","count",{action:"count.record",id:"real-count",lotId:lot.id,expectedVersion:lot.version,scope:"unallocated",physical:10});assert.equal(r.status,200);
  assert.equal(db.prepare("SELECT qty FROM lots").get().qty,12);
  assert.equal((await post("w","counts",{action:"count.decide",countId:"real-count",decision:"approved",reasonCode:"count_difference"})).status,403);
  assert.equal((await post("m","counts",{action:"count.decide",countId:"real-count",decision:"approved",reasonCode:"count_difference"})).status,200);
  assert.equal(db.prepare("SELECT qty FROM lots").get().qty,10);
 }finally{await close(local);db.close();}
});

test("installer provisions non-demo SQLite, role tokens, catalog and isolated central key; refuses overwrite",async()=>{
 const {provision}=await import("../apps/runtime/setup.mjs");const {mkdtempSync,readFileSync,rmSync}=await import("node:fs");const {tmpdir}=await import("node:os");const {join}=await import("node:path");
 const root=mkdtempSync(join(tmpdir(),"sahin-setup-test-")),local=join(root,"local"),central=join(root,"central");
 try{
  provision("central",central,{stores:[{id:"actual",name:"Actual",timezone:"Europe/Berlin"}]});
  const key=join(central,"stock-actual.key");assert.match(readFileSync(key,"utf8"),/^[a-f0-9]{64}\n$/);
  provision("local",local,{store:{id:"actual",name:"Actual",timezone:"Europe/Berlin"},staff:[{id:"worker",role:"warehouse"}],suppliers:[{id:"supplier",name:"Supplier"}],locations:[{code:"S1",kind:"shelf"}],products:[{id:"p",gtin:"4006381333931",nameDe:"Milch",nameTr:"Süt",priceCents:"200",dateKind:"USE"}],transferEndpoint:"https://example.test/api/v1/stock",stockKeyPath:key});
  const cfg=JSON.parse(readFileSync(join(local,"config.json"),"utf8"));assert.equal(cfg.storeId,"actual");assert.equal(cfg.credentials.length,3);assert.equal(new Set(cfg.credentials.map(c=>c.token)).size,3);assert.equal(readFileSync(cfg.transfer.keyFile,"utf8"),readFileSync(key,"utf8"));
  const db=new DatabaseSync(join(local,"local.sqlite"));try{assert.equal(db.prepare("SELECT id FROM stores").get().id,"actual");assert.equal(db.prepare("SELECT COUNT(*) n FROM lots").get().n,0);assert.equal(db.prepare("SELECT gtin FROM products").get().gtin,"04006381333931");assert.equal(db.prepare("SELECT date_kind FROM receiving_profiles").get().date_kind,"USE");}finally{db.close();}
  assert.throws(()=>provision("local",local,{store:{id:"actual"}}),/DATA_DIRECTORY_EXISTS/);
  assert.throws(()=>provision("local",join(root,"bad"),{store:{id:"actual"},host:"0.0.0.0"}),/NETWORK_TLS_REQUIRED/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test("master data maintenance is role-gated and backed up as consistent SQLite",async()=>{
 const {addMasterData}=await import("../apps/runtime/setup.mjs"),{dailyBackup}=await import("../apps/runtime/backup.mjs"),{mkdtempSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os"),{join}=await import("node:path");
 const dir=mkdtempSync(join(tmpdir(),"sahin-backup-")),db=new DatabaseSync(":memory:");loadSchema(db);
 try{
  db.exec("INSERT INTO stores(id,name) VALUES('s','Store'); INSERT INTO staff(id,role) VALUES('w','warehouse'),('m','manager'); INSERT INTO staff_stores VALUES('w','s'),('m','s');");
  const r={actorId:"w",storeId:"s",kind:"suppliers",row:{id:"sup",name:"Supplier"},at:new Date().toISOString()};
  assert.throws(()=>addMasterData(db,r),/FORBIDDEN/);
  addMasterData(db,{...r,actorId:"m"});assert.equal(db.prepare("SELECT COUNT(*) n FROM audit_events").get().n,1);
  assert.throws(()=>addMasterData(db,{...r,actorId:"m"}));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM suppliers").get().n,1);
  const at=new Date("2026-12-15T12:00:00Z"),b=dailyBackup(db,dir,"local",at);assert.equal(b.created,true);assert.equal(dailyBackup(db,dir,"local",at).created,false);
  const copy=new DatabaseSync(b.path,{readOnly:true});try{assert.equal(copy.prepare("SELECT name FROM suppliers").get().name,"Supplier");}finally{copy.close();}
 }finally{db.close();rmSync(dir,{recursive:true,force:true});}
});

test("offline maintenance protects runtime lock, rotates staff credential, restores into recovery quarantine",async()=>{
 const {provision}=await import("../apps/runtime/setup.mjs"),{lockRuntime,staffMaintenance,restoreOffline,inspectInstall}=await import("../apps/runtime/maintenance.mjs"),{dailyBackup}=await import("../apps/runtime/backup.mjs"),{openDatabase}=await import("../apps/runtime/database.mjs");
 const {mkdtempSync,readFileSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os"),{join}=await import("node:path");
 const root=mkdtempSync(join(tmpdir(),"sahin-maint-")),dir=join(root,"local");
 try{
  provision("local",dir,{store:{id:"actual",name:"Actual"},staff:[{id:"w",role:"warehouse"}]});
  const unlock=lockRuntime(dir);assert.throws(()=>lockRuntime(dir),/RUNTIME_RUNNING/);
  let cfg=JSON.parse(readFileSync(join(dir,"config.json"),"utf8")),db=openDatabase(join(dir,"local.sqlite"),"local");
  try{
   const ownerToken=cfg.credentials.find(c=>c.actorId==="owner").token;
   const input={ownerId:"owner",ownerToken,action:"rotate",actorId:"w"};
   assert.throws(()=>staffMaintenance(db,dir,cfg,{...input,ownerToken:"wrong"}),/FORBIDDEN/);
   const result=staffMaintenance(db,dir,cfg,input);assert.notEqual(result.token,cfg.credentials.find(c=>c.actorId==="w").token);
   cfg=JSON.parse(readFileSync(join(dir,"config.json"),"utf8"));assert.equal(result.token,cfg.credentials.find(c=>c.actorId==="w").token);
   assert.equal(inspectInstall(db,"local",cfg).database,true);
   dailyBackup(db,cfg.backupDir,"local",new Date("2026-12-15T12:00:00Z"));
   db.exec("INSERT INTO suppliers VALUES('new','New')");
  }finally{db.close();}
  const r=restoreOffline("local",dir,cfg,"local-2026-12-15.sqlite");assert.equal(r.recoveryPending,true);
  assert.equal(JSON.parse(readFileSync(join(dir,"config.json"),"utf8")).recoveryPending,true);
  db=openDatabase(join(dir,"local.sqlite"),"local");try{assert.equal(db.prepare("SELECT COUNT(*) n FROM suppliers").get().n,0);}finally{db.close();}
  unlock();
 }finally{rmSync(root,{recursive:true,force:true});}
});

test("real browser hold resolution requires manager and explicit confirmation, POS status is honest",async()=>{
 const db=new DatabaseSync(":memory:");loadSchema(db);
 db.exec("INSERT INTO stores(id,name) VALUES('s','Store'); INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200); INSERT INTO staff(id,role) VALUES('w','warehouse'),('m','manager'); INSERT INTO staff_stores VALUES('w','s'),('m','s'); INSERT INTO lots(id,store_id,product_id,lot_code,date_kind) VALUES('l','s','p','A','NONE'); INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e','l','RECEIPT',12);");
 const cfg={storeId:"s",credentials:[{kind:"staff",actorId:"w",token},{kind:"staff",actorId:"m",token:"m".repeat(64)}]},local=localServer(db,cfg);
 try{
  const a=await listen(local),auth=role=>"Basic "+Buffer.from(role+":"+(role==="m"?"m".repeat(64):token)).toString("base64"),post=(role,data)=>fetch(a+"/app?screen=disposition",{method:"POST",headers:{authorization:auth(role),origin:a,"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams(data)});
  assert.equal((await post("w",{action:"warehouse.hold",id:"hold-1",lotId:"l",expectedVersion:2,quantity:4,reasonCode:"damage"})).status,200);
  const action={action:"hold.dispose",id:"dispose-1",lotId:"l",holdId:"hold-1",expectedVersion:3,quantity:2,reasonCode:"damage",confirmed:"yes"};
  assert.equal((await post("w",action)).status,403);
  assert.equal((await post("m",{...action,confirmed:""})).status,400);
  assert.equal((await post("m",action)).status,200);
  assert.equal(db.prepare("SELECT qty FROM lots").get().qty,10);
  assert.equal(db.prepare("SELECT qty FROM lot_held").get().qty,2);
  const html=await (await fetch(a+"/app?screen=posStatus",{headers:{authorization:auth("m")}})).text();assert.match(html,/Hazır değil/);assert.match(html,/no_active_source/);
 }finally{await close(local);db.close();}
});

test("email channel is opt-in and requires verification; provider adapter uses a stable idempotency key",async()=>{
 const {initEmail,requestConsent,consentAction,sendEmail}=await import("../apps/runtime/email-channel.mjs"),{createHmac}=await import("node:crypto");
 const db=new DatabaseSync(":memory:");loadCentralSchema(db);initEmail(db);
 try{
  db.exec("INSERT INTO central_stores(id,timezone) VALUES('s','Europe/Berlin')");
  const at="2026-12-15T10:00:00Z",c={key:"x".repeat(64),apiKey:"re_test",from:"sender@example.test"};
  const row=requestConsent(db,{storeId:"s",email:"test@example.test",lang:"tr",at});
  assert.ok(row);assert.equal(db.prepare("SELECT COUNT(*) n FROM offer_subscriptions").get().n,0);
  assert.equal(requestConsent(db,{storeId:"s",email:"test@example.test",lang:"tr",at}),null);
  const token=action=>createHmac("sha256",c.key).update(action+":"+row.id+":"+row.nonce).digest("hex");
  assert.throws(()=>consentAction(db,c,{action:"confirm",id:row.id,token:token("confirm"),at}),/INVALID_CONSENT_LINK/);
  db.prepare("UPDATE email_contacts SET last_confirmation_at=? WHERE id=?").run(at,row.id);
  assert.equal(consentAction(db,c,{action:"confirm",id:row.id,token:token("confirm"),at}).active,true);
  assert.equal(db.prepare("SELECT active FROM offer_subscriptions").get().active,1);
  assert.equal(consentAction(db,c,{action:"unsubscribe",id:row.id,token:token("unsubscribe"),at:"2026-12-15T10:01:00Z"}).active,false);
  assert.equal(db.prepare("SELECT active FROM offer_subscriptions").get().active,0);
  assert.equal(await sendEmail(c,{to:row.email,subject:"test",text:"test",id:"stable-test"},async(url,opts)=>{assert.equal(url,"https://api.resend.com/emails");assert.equal(opts.headers["Idempotency-Key"],"stable-test");return {ok:true,json:async()=>({id:"accepted"})};}),true);
 }finally{db.close();}
});

test("native XLSX transfer archives the exact authenticated snapshot and preserves barcode text",async()=>{
 const {stockWorkbook}=await import("../packages/integration/stock-xlsx.mjs"),{acceptWorkbook,workbookEvidence,sendWorkbook}=await import("../apps/runtime/stock-workbook.mjs"),{signSnapshot}=await import("../packages/integration/snapshot-signature.mjs"),{inflateRawSync}=await import("node:zlib");
 const {mkdtempSync,readFileSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os"),{join}=await import("node:path");
 const db=new DatabaseSync(":memory:"),root=mkdtempSync(join(tmpdir(),"sahin-xlsx-"));loadCentralSchema(db);
 try{
  db.exec("INSERT INTO central_stores(id,timezone) VALUES('s','Europe/Berlin')");
  const s={storeId:"s",businessDate:"2026-12-15",capturedAt:"2026-12-15T10:00:00Z",revision:1,rows:[{lotId:"l",gtin:"04006381333931",nameTr:"=1+1",physical:12}]};
  const bytes=stockWorkbook(s),key=Buffer.alloc(32,3);assert.equal(bytes.readUInt32LE(0),0x04034b50);
  let p=0,files={};while(bytes.readUInt32LE(p)===0x04034b50){const size=bytes.readUInt32LE(p+18),n=bytes.readUInt16LE(p+26),name=bytes.subarray(p+30,p+30+n).toString(),start=p+30+n;files[name]=inflateRawSync(bytes.subarray(start,start+size)).toString();p=start+size;}
  assert.match(files["xl/worksheets/sheet1.xml"],/04006381333931/);assert.match(files["xl/worksheets/sheet1.xml"],/t="inlineStr"><is><t xml:space="preserve">=1\+1/);assert.doesNotMatch(files["xl/worksheets/sheet1.xml"],/<f>/);
  db.prepare("INSERT INTO central_snapshots VALUES(?,?,?,?,?,?)").run("s",1,s.capturedAt,s.capturedAt,"hash",JSON.stringify(s));
  const req={storeId:"s",revision:1,bytes,key,dir:root,signature:signSnapshot(workbookEvidence("s",1,bytes),key)};
  assert.throws(()=>acceptWorkbook(db,{...req,signature:"0".repeat(64)}),/INVALID_SIGNATURE/);
  const invalid=Buffer.from("not a workbook");assert.throws(()=>acceptWorkbook(db,{...req,bytes:invalid,signature:signSnapshot(workbookEvidence("s",1,invalid),key)}),/WORKBOOK_MISMATCH/);
  const ack=await sendWorkbook("https://example.test/api/v1/stock",{...req,fetchImpl:async(url,o)=>{assert.equal(url.pathname,"/api/v1/stock.xlsx");return {ok:true,json:async()=>acceptWorkbook(db,{...req,bytes:o.body,signature:o.headers["x-sahin-signature"]})};}});
  assert.equal(ack.archived,true);assert.deepEqual(readFileSync(join(root,"s","2026-12-15.xlsx")),bytes);
 }finally{db.close();rmSync(root,{recursive:true,force:true});}
});

test("automatic campaign preparation creates only eligible proposals, never fabricates approval or price confirmation",async()=>{
 const {prepareDueCampaigns}=await import("../apps/runtime/local-server.mjs"),{recordPosCheckpoint}=await import("../packages/storage/pos-integrity.mjs"),{warehouseOperation}=await import("../packages/storage/warehouse-service.mjs");
 const db=new DatabaseSync(":memory:");loadSchema(db);
 try{
  db.exec("INSERT INTO stores(id,name) VALUES('s','Store'); INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200); INSERT INTO staff(id,role) VALUES('m','manager'),('c','cashier'); INSERT INTO staff_stores VALUES('m','s'),('c','s'); INSERT INTO pos_sources VALUES('s','pos','shelf_only',1); INSERT INTO store_locations(store_id,code,kind) VALUES('s','S','shelf'); INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('l','s','p','A','USE','2026-12-16'); INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e','l','RECEIPT',10);");
  const at="2026-12-15T10:00:00Z",cfg={storeId:"s",campaignActorId:"m"};
  warehouseOperation(db,{actorId:"m",id:"putaway",lotId:"l",kind:"move",quantity:10,toLocation:"S",reasonCode:"putaway",expectedVersion:2,at});
  assert.equal(prepareDueCampaigns(db,cfg,at).prepared,0);
  recordPosCheckpoint(db,{actorId:"c",storeId:"s",sourceId:"pos",id:"cp",throughSequence:0,at});
  assert.equal(prepareDueCampaigns(db,cfg,at).prepared,1);
  assert.equal(prepareDueCampaigns(db,cfg,at).prepared,0);
  assert.equal(db.prepare("SELECT status FROM campaigns").get().status,"pending");
  assert.equal(db.prepare("SELECT COUNT(*) n FROM campaign_price_confirmations").get().n,0);
 }finally{db.close();}
});

test("actual staff UI shares role-specific theme controls without losing selected view or authorization",async()=>{
 const db=new DatabaseSync(":memory:");loadSchema(db);
 db.exec("INSERT INTO stores(id,name) VALUES('s','Store'); INSERT INTO staff(id,role) VALUES('w','warehouse'); INSERT INTO staff_stores VALUES('w','s');");
 const server=localServer(db,{storeId:"s",credentials:[{kind:"staff",actorId:"w",token}]});
 try{
  const a=await listen(server),headers={authorization:"Basic "+Buffer.from("w:"+token).toString("base64")};
  const r=await fetch(a+"/app?screen=tasks&design=classic&theme=nordic&lang=de",{headers});assert.equal(r.status,200);
  const html=await r.text();assert.match(html,/data-role="warehouse" data-design="classic" data-theme="nordic"/);assert.match(html,/class="fan-trigger"/);assert.match(html,/screen=tasks/);assert.match(html,/class="flag"/);assert.match(r.headers.get("content-security-policy"),/script-src 'self'/);
  assert.equal((await fetch(a+"/preview-ui.js")).status,200);
 }finally{await close(server);db.close();}
});

test("recovery resumes only after fresh real POS checkpoint and maintains monotone export revisions",async()=>{
 const {provision}=await import("../apps/runtime/setup.mjs"),{restoreOffline,finishRecovery}=await import("../apps/runtime/maintenance.mjs"),{dailyBackup}=await import("../apps/runtime/backup.mjs"),{openDatabase}=await import("../apps/runtime/database.mjs"),{recordPosCheckpoint}=await import("../packages/storage/pos-integrity.mjs"),{exportStockSnapshot}=await import("../packages/storage/stock-export-service.mjs");
 const {mkdtempSync,readFileSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os"),{join}=await import("node:path");
 const root=mkdtempSync(join(tmpdir(),"sahin-resume-")),dir=join(root,"local");
 try{
  provision("local",dir,{store:{id:"actual",name:"Actual"}});
  let cfg=JSON.parse(readFileSync(join(dir,"config.json"),"utf8")),db=openDatabase(join(dir,"local.sqlite"),"local");
  const at=new Date().toISOString(),day=at.slice(0,10),ownerToken=cfg.credentials.find(c=>c.actorId==="owner").token;
  try{dailyBackup(db,cfg.backupDir,"local",new Date(at));exportStockSnapshot(db,{actorId:"owner",storeId:"actual",at},{revisionFloor:10});}finally{db.close();}
  restoreOffline("local",dir,cfg,"local-"+day+".sqlite");cfg=JSON.parse(readFileSync(join(dir,"config.json"),"utf8"));assert.equal(cfg.recovery.baseline.revision,11);
  db=openDatabase(join(dir,"local.sqlite"),"local");
  try{
   const now=new Date(Date.parse(cfg.recovery.startedAt)+1000).toISOString(),request={confirmed:true,ownerId:"owner",ownerToken,at:now};
   assert.throws(()=>finishRecovery(db,"local",dir,cfg,request),/RECOVERY_POS_NOT_RECONCILED/);
   recordPosCheckpoint(db,{id:"recovery-cp",actorId:"pos-terminal",storeId:"actual",sourceId:"pos-source",throughSequence:0,at:now});
   assert.equal(finishRecovery(db,"local",dir,cfg,request).ready,true);
   const restored=JSON.parse(readFileSync(join(dir,"config.json"),"utf8"));assert.equal(restored.recoveryPending,false);assert.equal(restored.exportRevisionFloor,11);
   assert.equal(exportStockSnapshot(db,{actorId:"owner",storeId:"actual",at:now},{revisionFloor:restored.exportRevisionFloor}).snapshot.revision,12);
  }finally{db.close();}
 }finally{rmSync(root,{recursive:true,force:true});}
});
test("central recovery blocks public pages and requires newer snapshots before release",async()=>{
 const db=new DatabaseSync(":memory:");loadCentralSchema(db);
 db.exec("INSERT INTO central_stores(id,timezone) VALUES('s','Europe/Berlin')");
 const server=centralServer(db,{recoveryPending:true,recovery:{startedAt:new Date().toISOString(),baseline:{stores:[{id:"s",revision:1}]}}});
 try{const a=await listen(server);assert.equal((await fetch(a+"/customer?store=s")).status,503);assert.equal((await fetch(a+"/api/v1/offers?store=s")).status,503);}finally{await close(server);db.close();}
});

test("daily workbook survives offline midnight, sends historical days without publishing them",async()=>{
 const {queueStockTransfer}=await import("../packages/storage/stock-transfer-service.mjs");
 const {captureDailyWorkbook,deliverDailyWorkbook,acceptDailyWorkbook}=await import("../apps/runtime/daily-workbook.mjs");
 const {mkdtempSync,existsSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os"),{join}=await import("node:path");
 const root=mkdtempSync(join(tmpdir(),"daily-xlsx-")),db=new DatabaseSync(":memory:"),central=new DatabaseSync(":memory:");
 loadSchema(db);loadCentralSchema(central);
 try{
  db.exec("INSERT INTO stores(id,name) VALUES('s','Actual'); INSERT INTO staff(id,role) VALUES('m','manager'); INSERT INTO staff_stores VALUES('m','s');");
  central.exec("INSERT INTO central_stores(id,timezone) VALUES('s','Europe/Berlin')");
  for(const at of ["2026-12-15T10:00:00Z","2026-12-16T10:00:00Z"]){
   queueStockTransfer(db,{actorId:"m",storeId:"s",at});
   captureDailyWorkbook(db,"s",join(root,"local"));
  }
  assert.equal(db.prepare("SELECT COUNT(*) n FROM daily_workbook_queue WHERE sent_revision=0").get().n,2);
  assert.ok(existsSync(join(root,"local","s","2026-12-15.xlsx")));
  const key=Buffer.alloc(32,4),request={storeId:"s",endpoint:"https://example.test/api/v1/stock",key,dir:root};
  await assert.rejects(()=>deliverDailyWorkbook(db,{...request,fetchImpl:async()=>{throw Error("OFFLINE");}}));
  assert.equal(db.prepare("SELECT COUNT(*) n FROM daily_workbook_queue WHERE sent_revision=0").get().n,2);
  const send=()=>deliverDailyWorkbook(db,{...request,fetchImpl:async(url,o)=>{
   assert.equal(url.pathname,"/api/v1/daily-stock");
   const ack=acceptDailyWorkbook(central,{storeId:"s",json:o.body,signature:o.headers["x-sahin-signature"],key,dir:join(root,"central"),at:"2026-12-17T10:00:00Z"});
   return {ok:true,json:async()=>ack};
  }});
  assert.equal((await send()).businessDate,"2026-12-15");assert.equal((await send()).businessDate,"2026-12-16");
  assert.equal((await send()).status,"idle");
  assert.equal(central.prepare("SELECT COUNT(*) n FROM central_snapshots").get().n,0);
  assert.equal(central.prepare("SELECT COUNT(*) n FROM central_workbook_archive").get().n,2);
  assert.ok(existsSync(join(root,"central","s","2026-12-15.xlsx")));
 }finally{db.close();central.close();rmSync(root,{recursive:true,force:true});}
});
test("automatic candidate changes with business day without confirming a new price",async()=>{
 const {prepareDueCampaigns}=await import("../apps/runtime/local-server.mjs");
 const {recordPosCheckpoint}=await import("../packages/storage/pos-integrity.mjs");
 const {warehouseOperation}=await import("../packages/storage/warehouse-service.mjs");
 const db=new DatabaseSync(":memory:");loadSchema(db);
 try{
  db.exec("INSERT INTO stores(id,name) VALUES('s','Store'); INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200); INSERT INTO staff(id,role) VALUES('m','manager'),('c','cashier'); INSERT INTO staff_stores VALUES('m','s'),('c','s'); INSERT INTO pos_sources VALUES('s','pos','shelf_only',1); INSERT INTO store_locations(store_id,code,kind) VALUES('s','S','shelf'); INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('l','s','p','A','USE','2026-12-17'); INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e','l','RECEIPT',10);");
  const cfg={storeId:"s",campaignActorId:"m"},first="2026-12-15T10:00:00Z";
  warehouseOperation(db,{actorId:"m",id:"putaway",lotId:"l",kind:"move",quantity:10,toLocation:"S",reasonCode:"putaway",expectedVersion:2,at:first});
  for(const [id,at,percent] of [["one",first,30],["two","2026-12-16T10:00:00Z",50]]){
   recordPosCheckpoint(db,{actorId:"c",storeId:"s",sourceId:"pos",id,throughSequence:0,at});
   assert.equal(prepareDueCampaigns(db,cfg,at).prepared,1);
   assert.equal(db.prepare("SELECT percent FROM campaigns WHERE status='pending'").get().percent,percent);
  }
  assert.equal(db.prepare("SELECT COUNT(*) n FROM campaign_price_confirmations").get().n,0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM campaigns WHERE status='cancelled'").get().n,1);
 }finally{db.close();}
});
test("manager decisions distinguish cost evidence from potential revenue and enforce role",async()=>{
 const {managerDecisions}=await import("../packages/storage/manager-decisions.mjs");
 const db=new DatabaseSync(":memory:");loadSchema(db);
 try{
  db.exec("INSERT INTO stores(id,name) VALUES('s','Store'); INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200); INSERT INTO staff(id,role) VALUES('m','manager'),('w','warehouse'); INSERT INTO staff_stores VALUES('m','s'),('w','s'); INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('l','s','p','A','USE','2026-12-16'); INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e','l','RECEIPT',10);");
  const ctx={actorId:"m",storeId:"s",at:"2026-12-15T10:00:00Z"};
  const d=managerDecisions(db,ctx);assert.equal(d.summary.units,10);assert.equal(d.summary.unknownCostUnits,10);assert.equal(d.ready,false);assert.equal(d.summary.suggestedGrossCents,0);
  assert.throws(()=>managerDecisions(db,{...ctx,actorId:"w"}),/FORBIDDEN/);
  const local=localServer(db,{storeId:"s",credentials:[{kind:"staff",actorId:"m",token}]});
  try{const a=await listen(local);const r=await fetch(a+"/app",{headers:{authorization:"Basic "+Buffer.from("m:"+token).toString("base64")}});assert.equal(r.status,200);assert.match(await r.text(),/Bugünkü kararlar/);}finally{await close(local);}
 }finally{db.close();}
});
test("schema v1 upgrades without losing inventory",async()=>{
 const {openDatabase}=await import("../apps/runtime/database.mjs");
 const {mkdtempSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os"),{join}=await import("node:path");
 const root=mkdtempSync(join(tmpdir(),"sahin-migrate-")),path=join(root,"local.sqlite");
 try{
  let db=new DatabaseSync(path);loadSchema(db);
  db.exec("DROP TABLE daily_workbook_queue; PRAGMA user_version=1; INSERT INTO stores(id,name) VALUES('s','Actual');");db.close();
  db=openDatabase(path,"local");try{assert.equal(db.prepare("PRAGMA user_version").get().user_version,2);assert.equal(db.prepare("SELECT name FROM stores").get().name,"Actual");assert.equal(db.prepare("SELECT COUNT(*) n FROM daily_workbook_queue").get().n,0);}finally{db.close();}
 }finally{rmSync(root,{recursive:true,force:true});}
});

test("corrupt original DB requires independent recovery evidence and restores only in quarantine",async()=>{
 const {provision}=await import("../apps/runtime/setup.mjs"),{restoreOffline}=await import("../apps/runtime/recovery.mjs"),{dailyBackup}=await import("../apps/runtime/backup.mjs"),{openDatabase}=await import("../apps/runtime/database.mjs");
 const {mkdtempSync,readFileSync,writeFileSync,rmSync}=await import("node:fs"),{tmpdir}=await import("node:os"),{join}=await import("node:path");
 const root=mkdtempSync(join(tmpdir(),"sahin-corrupt-")),dir=join(root,"local");
 try{
  provision("local",dir,{store:{id:"actual",name:"Actual"},staff:[{id:"w",role:"warehouse"}]});
  const cfg=JSON.parse(readFileSync(join(dir,"config.json"),"utf8")),db=openDatabase(join(dir,"local.sqlite"),"local");
  try{dailyBackup(db,cfg.backupDir,"local",new Date("2026-12-15T10:00:00Z"));}finally{db.close();}
  writeFileSync(join(dir,"local.sqlite"),"corrupt");
  assert.throws(()=>restoreOffline("local",dir,cfg,"local-2026-12-15.sqlite"),/RECOVERY_EVIDENCE_REQUIRED/);
  const evidence={confirmed:true,reference:"verified upstream test journal",source:"pos-source",throughSequence:12,revision:22,ownerId:"owner",ownerToken:cfg.credentials.find(c=>c.actorId==="owner").token};
  assert.equal(restoreOffline("local",dir,cfg,"local-2026-12-15.sqlite",{evidence}).recoveryPending,true);
  const after=JSON.parse(readFileSync(join(dir,"config.json"),"utf8"));assert.equal(after.recovery.baseline.revision,22);assert.equal(after.recovery.baseline.throughSequence,12);
  assert.doesNotMatch(JSON.stringify(after.recovery),new RegExp(evidence.ownerToken));
  const restored=openDatabase(join(dir,"local.sqlite"),"local");try{assert.equal(restored.prepare("SELECT active FROM staff WHERE id='w'").get().active,0);assert.equal(restored.prepare("SELECT active FROM staff WHERE id='owner'").get().active,1);}finally{restored.close();}
 }finally{rmSync(root,{recursive:true,force:true});}
});

test("staff task links retain exact batch scope through view and form controls",async()=>{
 const db=new DatabaseSync(":memory:");loadSchema(db);
 db.exec("INSERT INTO stores(id,name) VALUES('s','Actual'); INSERT INTO staff(id,role) VALUES('w','warehouse'); INSERT INTO staff_stores VALUES('w','s'); INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200); INSERT INTO lots(id,store_id,product_id,lot_code,date_kind) VALUES('l1','s','p','BATCH-FIRST','NONE'),('l2','s','p','BATCH-SECOND','NONE'); INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e1','l1','RECEIPT',2),('e2','l2','RECEIPT',3);");
 const server=localServer(db,{storeId:"s",credentials:[{kind:"staff",actorId:"w",token}]});
 try{
  const a=await listen(server),headers={authorization:"Basic "+Buffer.from("w:"+token).toString("base64")};
  const tasks=await (await fetch(a+"/app?screen=tasks",{headers})).text();
  assert.match(tasks,/screen=move&amp;lot=l2/);
  const r=await fetch(a+"/app?screen=move&lot=l2",{headers});assert.equal(r.status,200);
  const html=await r.text();assert.match(html,/BATCH-SECOND/);assert.doesNotMatch(html,/BATCH-FIRST/);
  assert.match(html,/screen=move&amp;lot=l2/);assert.match(html,/name="lotId" value="l2"/);
  assert.match(html,/Tüm partiler/);
 }finally{await close(server);db.close();}
});

test("real warehouse scan keeps ambiguous EAN read-only until operator chooses a lot",async()=>{
 const db=new DatabaseSync(":memory:");loadSchema(db);
 db.exec("INSERT INTO stores(id,name) VALUES('s','Actual'); INSERT INTO staff(id,role) VALUES('w','warehouse'); INSERT INTO staff_stores VALUES('w','s'); INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200); INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('l1','s','p','A','USE','2026-12-17'),('l2','s','p','B','USE','2026-12-18'); INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e1','l1','RECEIPT',2),('e2','l2','RECEIPT',3);");
 const server=localServer(db,{storeId:"s",credentials:[{kind:"staff",actorId:"w",token}]});
 try{
  const a=await listen(server),headers={authorization:"Basic "+Buffer.from("w:"+token).toString("base64")};
  const query=async(q)=>{const r=await fetch(a+"/app?screen=count&q="+encodeURIComponent(q),{headers});assert.equal(r.status,200);return r.text();};
  const multiple=await query("04006381333931");assert.match(multiple,/lot=l1/);assert.match(multiple,/lot=l2/);assert.doesNotMatch(multiple,/name="action" value="count.record"/);
  const exact=await query("(01)04006381333931(10)B(17)261218");assert.match(exact,/name="lotId" value="l2"/);assert.doesNotMatch(exact,/name="lotId" value="l1"/);
  const invalid=await query("(01)04006381333930");assert.match(invalid,/Barkod çözümlenemedi/);assert.doesNotMatch(invalid,/name="action" value="count.record"/);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM stock_counts").get().n,0);
 }finally{await close(server);db.close();}
});

test("approved branding is identical on local and public servers without exposing arbitrary assets",async()=>{
 const {readFileSync}=await import("node:fs");
 const original=readFileSync(new URL("../assets/brand/sahin-original.webp",import.meta.url));
 const db=new DatabaseSync(":memory:"),central=new DatabaseSync(":memory:");
 loadSchema(db);loadCentralSchema(central);
 const local=localServer(db,{}),remote=centralServer(central,{});
 try{
  for(const server of [local,remote]){
   const address=await listen(server);
   const r=await fetch(address+"/assets/brand/sahin-original.webp");
   assert.equal(r.status,200);assert.equal(r.headers.get("content-type"),"image/webp");
   assert.deepEqual(Buffer.from(await r.arrayBuffer()),original);
   const h=await fetch(address+"/assets/brand/sahin-original.webp",{method:"HEAD"});
   assert.equal(h.status,200);assert.equal((await h.arrayBuffer()).byteLength,0);
   assert.notEqual((await fetch(address+"/assets/brand/sahin.ico")).status,200);
  }
 }finally{await close(local);await close(remote);db.close();central.close();}
});
