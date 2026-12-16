// Trusted installer: no browser, no demo records, no SQL required.
import { existsSync,mkdirSync,mkdtempSync,readFileSync,writeFileSync,renameSync,rmSync,statSync } from "node:fs";
import { resolve,dirname,join } from "node:path";
import { randomBytes,randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import { openDatabase } from "./database.mjs";
import { adjustLocation } from "../../packages/storage/locations.mjs";
import { transaction,actorFromDb } from "../../packages/storage/db-helpers.mjs";
import { requirePermission } from "../../packages/domain/permissions.mjs";
import { passwordRecord, pinRecord } from "./passwords.mjs";
import { availableLogin, staffName } from "./staff-names.mjs";
import { gtinKey } from "../../packages/domain/barcode.mjs";
const id=x=>{if(typeof x!=="string"||!/^[A-Za-z0-9_-]{1,64}$/.test(x)||["demo","__proto__","constructor","prototype"].includes(x))throw Error("INVALID_ID");return x;};
const str=(x,n=200)=>{if(typeof x!=="string"||!x.trim()||x.length>n||/[\x00-\x1f]/.test(x))throw Error("INVALID_TEXT");return x.trim();};
const num=(x,min=0,max=1000000000)=>{if(!/^\d+$/.test(String(x))||!Number.isSafeInteger(Number(x))||Number(x)<min||Number(x)>max)throw Error("INVALID_NUMBER");return Number(x);};
const tz=x=>{try{new Intl.DateTimeFormat("en",{timeZone:x}).format();return x;}catch{throw Error("INVALID_TIMEZONE");}};
const secret=()=>randomBytes(32).toString("hex");
const write=(path,value)=>writeFileSync(path,value,{mode:0o600,flag:"wx"});
const readKey=path=>{const key=readFileSync(path,"utf8").trim();if(!/^[a-f0-9]{64}$/.test(key))throw Error("INVALID_STOCK_KEY");return key;};
export function readTsv(path,columns){
 if(!path)return [];
 const p=resolve(path);if(statSync(p).size>25*1024*1024)throw Error("MASTER_FILE_TOO_LARGE");
 const rows=readFileSync(p,"utf8").replace(/^\uFEFF/,"").split(/\r?\n/).filter(x=>x.trim());
 if(!rows.length||rows.shift()!==columns.join("\t"))throw Error("MASTER_HEADER_MISMATCH");
 if(rows.length>100000)throw Error("MASTER_ROW_LIMIT");
 return rows.map((line,i)=>{const cells=line.split("\t");if(cells.length!==columns.length)throw Error("MASTER_COLUMNS_ROW_"+(i+2));return Object.fromEntries(columns.map((k,j)=>[k,cells[j].trim()]));});
}
export const columns={products:["id","gtin","internalCode","nameDe","nameTr","priceCents","dateKind","caseGtin","unitsPerCase","netCostCents","vatBasisPoints"],suppliers:["id","name"],locations:["code","kind"],staff:["id","role"]};
function validateNetwork(p,kind){
 const host=p.host||"127.0.0.1",port=num(p.port??(kind==="local"?8781:8782),1,65535);
 if(!["127.0.0.1","::1","0.0.0.0","::"].includes(host))throw Error("INVALID_LISTEN_HOST");
 const cfg={host,port};
 if(p.tlsKey||p.tlsCert){
  if(!p.tlsKey||!p.tlsCert)throw Error("TLS_PAIR_REQUIRED");
  cfg.tlsKey=resolve(p.tlsKey);cfg.tlsCert=resolve(p.tlsCert);
  if(!statSync(cfg.tlsKey).isFile()||!statSync(cfg.tlsCert).isFile())throw Error("TLS_FILE_REQUIRED");
 }
 if(!["127.0.0.1","::1"].includes(host)&&!cfg.tlsKey)throw Error("NETWORK_TLS_REQUIRED");
 if(p.uiOrigin){const u=new URL(p.uiOrigin);if(u.origin!==p.uiOrigin||u.protocol!==(cfg.tlsKey?"https:":"http:"))throw Error("INVALID_UI_ORIGIN");cfg.uiOrigin=u.origin;}
 if(kind==="local"&&!["127.0.0.1","::1"].includes(host)&&!cfg.uiOrigin)throw Error("UI_ORIGIN_REQUIRED");
 return cfg;
}
export function insertMaster(db,storeId,data){
    const seen=new Set();
    for(const p of data.products??[]){
     const barcode=p.gtin?gtinKey(p.gtin):null,internal=p.internalCode?id(p.internalCode):null;
     if(p.gtin&&!barcode||!barcode&&!internal||barcode&&seen.has(barcode))throw Error("INVALID_OR_DUPLICATE_GTIN");
     if(barcode)seen.add(barcode);
     const caseCode=p.caseGtin?gtinKey(p.caseGtin):null,units=p.unitsPerCase?num(p.unitsPerCase,1):null;
     if(p.caseGtin&&!caseCode||!!caseCode!==(units!==null)||!["MHD","USE","NONE","UNKNOWN"].includes(p.dateKind))throw Error("INVALID_PRODUCT_PROFILE");
     db.prepare("INSERT INTO products(id,gtin,internal_code,name_de,name_tr,price_cents) VALUES(?,?,?,?,?,?)").run(id(p.id),barcode,internal,str(p.nameDe),str(p.nameTr),num(p.priceCents));
     db.prepare("INSERT INTO receiving_profiles VALUES(?,?,?,?,?,?)").run(p.id,p.dateKind,caseCode,units,p.netCostCents===""||p.netCostCents==null?null:num(p.netCostCents),p.vatBasisPoints===""||p.vatBasisPoints==null?null:num(p.vatBasisPoints,0,10000));
    }
    for(const p of data.suppliers??[])db.prepare("INSERT INTO suppliers VALUES(?,?)").run(id(p.id),str(p.name));
    for(const l of data.locations??[]){if(!["warehouse","shelf"].includes(l.kind))throw Error("INVALID_LOCATION");db.prepare("INSERT INTO store_locations(store_id,code,kind) VALUES(?,?,?)").run(storeId,id(l.code),l.kind);}
}
export function addMasterData(db,{actorId,storeId,at,kind,row}){
 requirePermission(actorFromDb(db,actorId),"settings.manage",storeId);
 if(!["products","suppliers","locations"].includes(kind))throw Error("INVALID_MASTER_KIND");
 return transaction(db,()=>{
  insertMaster(db,storeId,{[kind]:[row]});
  const target=row.id??row.code;
  db.prepare("INSERT INTO audit_events(id,actor_id,store_id,action,target_type,target_id,at_utc,after_json) VALUES(?,?,?,?,?,?,?,?)").run(randomUUID(),actorId,storeId,"settings.manage",kind,target,at,JSON.stringify({operation:"create"}));
  return {status:"created",id:target};
 });
}
function seedTrainingStock(db,storeId){
 const products=[
  ["milk","2000000000015","Milch","Süt",129,12],
  ["bread","2000000000022","Brot","Ekmek",219,18],
  ["water","2000000000039","Wasser","Su",69,24],
  ["chocolate","2000000000046","Schokolade","Çikolata",159,15],
  ["oil","2000000000053","Sonnenblumenöl","Ayçiçek yağı",349,10]
 ];
 insertMaster(db,storeId,{locations:[{code:"S1",kind:"shelf"},{code:"D1",kind:"warehouse"}],suppliers:[{id:"training-supplier",name:"Deneme tedarikçisi / Testlieferant"}]});
 const lot=db.prepare("INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES(?,?,?,'TRAINING',?,?)");
 const movement=db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta,created_at) VALUES(?,?,'RECEIPT',?,?)");
 const at=new Date().toISOString();
 for(const [id,gtin,nameDe,nameTr,priceCents,qty] of products){
  const shelf=Math.ceil(qty/2), lotId="training-"+id;
  const expiry=id==="chocolate"?new Date(Date.parse(at)+2*86400000).toISOString().slice(0,10):null;
  const dateKind=expiry?"MHD":"NONE";
  insertMaster(db,storeId,{products:[{id,gtin,nameDe,nameTr,priceCents,dateKind}]});
  lot.run(lotId,storeId,id,dateKind,expiry);
  movement.run(randomUUID(),lotId,qty,at);
  adjustLocation(db,lotId,"S1",shelf);
  adjustLocation(db,lotId,"D1",qty-shelf);
 }
}
export function provision(kind,dir,plan){
 if(!["local","central"].includes(kind))throw Error("INVALID_RUNTIME_KIND");
 dir=resolve(dir);if(existsSync(dir))throw Error("DATA_DIRECTORY_EXISTS");
 const net=validateNetwork(plan,kind),stores=(kind==="local"?[plan.store]:plan.stores).map(s=>({id:id(s.id),name:str(s.name??s.id),timezone:tz(s.timezone??"Europe/Berlin")}));
 if(!stores.length||new Set(stores.map(s=>s.id)).size!==stores.length)throw Error("INVALID_STORES");
 mkdirSync(dirname(dir),{recursive:true});const stage=mkdtempSync(join(dirname(dir),".sahin-setup-"));let db;
 try{
  db=openDatabase(join(stage,kind+".sqlite"),kind);const config={...net,backupDir:join(dir,"backups"),spreadsheetDir:join(dir,"stock-excel")},credentials=[];
  if(kind==="central"){
   config.storeKeyFiles={};config.productImagesDir=join(dir,"product-images");mkdirSync(join(stage,"product-images"));
   transaction(db,()=>{for(const s of stores){db.prepare("INSERT INTO central_stores(id,timezone) VALUES(?,?)").run(s.id,s.timezone);const filename="stock-"+s.id+".key";write(join(stage,filename),secret()+"\n");config.storeKeyFiles[s.id]=join(dir,filename);}});
  }else{
   if(plan.training===true&&(net.host!=="127.0.0.1"||net.port!==18793||plan.store.id!=="training-market"||plan.transferEndpoint||plan.stockKeyPath))throw Error("INVALID_PLAN");
   const s=stores[0],owner=id(plan.ownerId||"owner"),posId=id(plan.posId||"pos-terminal"),sourceId=id(plan.sourceId||"pos-source");
   const staff=[{id:owner,role:"owner"},...(plan.staff??[]),{id:posId,role:"cashier"}];
   if(new Set(staff.map(x=>id(x.id))).size!==staff.length||staff.some(x=>!["owner","manager","warehouse","cashier","auditor"].includes(x.role)))throw Error("INVALID_STAFF");
   if(staff.slice(1,-1).some(p=>p.role==="owner"))throw Error("INVALID_STAFF");
   config.storeId=s.id;config.campaignActorId=owner;
   if(plan.register===true)config.register=true;
   transaction(db,()=>{
    db.prepare("INSERT INTO stores(id,name,timezone) VALUES(?,?,?)").run(s.id,s.name,s.timezone);
    for(const p of staff){db.prepare("INSERT INTO staff(id,role) VALUES(?,?)").run(p.id,p.role);db.prepare("INSERT INTO staff_stores VALUES(?,?)").run(p.id,s.id);const c={kind:p.id===posId?"pos":"staff",actorId:p.id,token:secret()};if(c.kind==="pos")c.sourceId=sourceId;credentials.push(c);}
    const allocation=plan.allocationMode??"shelf_only";if(!["shelf_only","shelf_and_unallocated"].includes(allocation))throw Error("INVALID_ALLOCATION");
    db.prepare("INSERT INTO pos_sources VALUES(?,?,?,1)").run(s.id,sourceId,allocation);
    insertMaster(db,s.id,plan);
    if(plan.training===true)seedTrainingStock(db,s.id);
   });
   if(plan.ownerPassword!==undefined){const c=credentials.find(x=>x.actorId===owner);c.password=passwordRecord(plan.ownerPassword);if(plan.ownerName)c.displayName=str(plan.ownerName,100);}
   for(const p of [{id:owner,name:plan.ownerName,pin:plan.ownerPin},...staff.slice(1,-1)]){
    if(p.pin===undefined&&p.name===undefined)continue;
    if(p.id===owner&&p.pin===undefined)continue;
    const c=credentials.find(x=>x.actorId===p.id);
    c.displayName=staffName(p.name);
    c.loginName=availableLogin(c.displayName,credentials,c.actorId);
    c.password=pinRecord(p.pin);
    delete c.token;
   }
   config.credentials=credentials;config.transfer=null;
   if(plan.transferEndpoint||plan.stockKeyPath){
    if(!plan.transferEndpoint||!plan.stockKeyPath)throw Error("TRANSFER_PAIR_REQUIRED");
    const u=new URL(plan.transferEndpoint);if(u.protocol!=="https:"||u.username||u.password||u.hash||u.search||u.pathname!=="/api/v1/stock")throw Error("HTTPS_STOCK_ENDPOINT_REQUIRED");
    write(join(stage,"stock.key"),readKey(resolve(plan.stockKeyPath))+"\n");
    config.transfer={endpoint:u.href,actorId:owner,keyFile:join(dir,"stock.key")};
   }
  }
  // Check DB before making installation visible. No overwrite and no opening stock invented.
  if(db.prepare("PRAGMA integrity_check").get().integrity_check!=="ok"||db.prepare("PRAGMA foreign_key_check").all().length)throw Error("DATABASE_CHECK_FAILED");
  db.close();db=null;write(join(stage,"config.json"),JSON.stringify(config,null,2));
  if(kind==="local")write(join(stage,"credentials.private.txt"),credentials.filter(c=>c.token).map(c=>c.kind+"\t"+c.actorId+"\t"+c.token).join("\n")+"\n");
  if(existsSync(dir))throw Error("DATA_DIRECTORY_EXISTS");
  renameSync(stage,dir);return {dir,kind,stores:stores.map(s=>s.id),staff:credentials.length};
 }catch(e){db?.close();rmSync(stage,{recursive:true,force:true});throw e;}
}
export async function setupWizard(kind,dir){
 if(!process.stdin.isTTY)throw Error("INTERACTIVE_SETUP_REQUIRED");
 const rl=createInterface({input:process.stdin,output:process.stdout});
 const ask=async(label,fallback="")=>(await rl.question(label+(fallback?" ["+fallback+"]":"")+": ")).trim()||fallback;
 try{
  console.log("SAHIN | Gerçek işletme kurulumu / Einrichtung\nYeni, boş veri klasörü oluşturulur. Mevcut veri üzerine yazılmaz.");
  const plan={host:await ask("Dinleme adresi / Listen-Adresse","127.0.0.1"),port:await ask("Port",kind==="local"?"8781":"8782")};
  if(!["127.0.0.1","::1"].includes(plan.host)||/^[ej]$/i.test(await ask("TLS kullan? / TLS? (e/j veya h/n)","h"))){
   plan.tlsKey=await ask("TLS özel anahtar dosyası / Schlüsseldatei");plan.tlsCert=await ask("TLS sertifika dosyası / Zertifikat");
   if(kind==="local")plan.uiOrigin=await ask("Tam HTTPS adresi / Origin (https://host:port)");
  }
  const store=async()=>({id:await ask("Şube kodu / Filial-ID"),name:await ask("Şube adı / Filialname"),timezone:await ask("Saat dilimi / Zeitzone","Europe/Berlin")});
  if(kind==="central"){plan.stores=[await store()];while((await ask("Başka şube? / Weitere Filiale? (e/j)","h")).match(/^[ej]$/i))plan.stores.push(await store());}
  else{
   plan.store=await store();plan.ownerId=await ask("Yetkili kullanıcı / Eigentümer","owner");plan.posId=await ask("POS makine kullanıcısı / POS-Konto","pos-terminal");plan.sourceId=await ask("POS kaynak kodu / POS-Quelle","pos-source");
   for(const k of ["staff","suppliers","locations","products"]){const p=await ask(k+" TSV dosya yolu (boş = atla / leer = überspringen)");plan[k]=readTsv(p,columns[k]);}
   plan.transferEndpoint=await ask("Merkez HTTPS stok adresi (boş = sonra / später)");
   if(plan.transferEndpoint)plan.stockKeyPath=await ask("Merkezden alınan şube anahtar dosyası / Schlüsseldatei");
  }
  if(!["EVET","JA"].includes((await ask("Kurulumu onayla / Bestätigen (EVET/JA)")).toUpperCase()))throw Error("SETUP_CANCELLED");
  const result=provision(kind,dir,plan);console.log("KURULUM_OK "+result.dir+"\nKimlik dosyalarını yalnız yetkili Windows hesabına açın. / Zugangsdaten schützen.");
  return result;
 }finally{rl.close();}
}
