// Portable folder entry point. Configuration and databases are not bundled.
import { existsSync,mkdirSync,readFileSync,writeFileSync,rmSync } from "node:fs";
import { resolve,dirname } from "node:path";
import { randomBytes } from "node:crypto";
import { emailSettings,startEmailLoop } from "./email-channel.mjs";
import { lockRuntime,maintenanceWizard } from "./maintenance.mjs";
import { startBackupLoop } from "./backup.mjs";
import { setupWizard } from "./setup.mjs";
import { openDatabase } from "./database.mjs";
import { localServer,startTransferLoop,startCampaignLoop } from "./local-server.mjs";
import { centralServer } from "./central-server.mjs";
const kind=process.argv[2],dir=resolve(process.argv[3]??"data");
if(!["local","central"].includes(kind))throw Error("INVALID_RUNTIME_KIND");
const configPath=resolve(dir,"config.json");
const databasePath=resolve(dir,kind+".sqlite");
const demo=process.argv.includes("--demo");
const existingConfig=existsSync(configPath);
// A configured installation must never silently create an empty replacement ledger.
if(existingConfig&&!existsSync(databasePath)&&!process.argv.includes("--maintenance"))throw Error("DATABASE_MISSING");
if(!existingConfig&&demo&&existsSync(dir))throw Error("DEMO_DIRECTORY_EXISTS");
if(!existsSync(configPath)&&!process.argv.includes("--demo")){
 if(process.argv.includes("--check")||process.argv.includes("--service-child"))throw Error("SETUP_REQUIRED");
 await setupWizard(kind,dir);
}
if(!existsSync(configPath)&&process.argv.includes("--demo")){
 mkdirSync(dir,{recursive:true});
 const config=kind==="local"?{host:"127.0.0.1",port:8781,storeId:"demo",credentials:[{kind:"staff",actorId:"manager",token:randomBytes(32).toString("hex")},{kind:"staff",actorId:"warehouse",token:randomBytes(32).toString("hex")},{kind:"pos",actorId:"cashier",sourceId:"demo-pos",token:randomBytes(32).toString("hex")}],transfer:null}:{host:"127.0.0.1",port:8782,storeKeyEnvs:{demo:"SAHIN_STOCK_KEY"}};
 writeFileSync(configPath,JSON.stringify(config,null,2),{flag:"wx",mode:0o600});
}
const unlock=lockRuntime(dir);
const config=JSON.parse(readFileSync(configPath,"utf8"));
if(demo&&(kind==="local"?config.storeId!=="demo":!Object.hasOwn(config.storeKeyEnvs??{},"demo")))throw Error("DEMO_REQUIRES_DEMO_CONFIGURATION");
if(!process.argv.includes("--demo"))config.spreadsheetDir??=resolve(dir,"stock-excel");
if(process.argv.includes("--maintenance")){try{await maintenanceWizard(kind,dir,config);}finally{unlock();}process.exit(0);}
const recovery=process.argv.includes("--recovery");
if(config.recoveryPending&&!recovery)throw Error("RECOVERY_PENDING: use --recovery then --maintenance option 6");
if(recovery&&!config.recoveryPending)throw Error("RECOVERY_NOT_PENDING");
const db=openDatabase(databasePath,kind);
if(process.argv.includes("--demo")&&kind==="local"&&config.storeId==="demo"&&!db.prepare("SELECT id FROM stores WHERE id='demo'").get()){
 db.exec(`BEGIN;INSERT INTO stores(id,name) VALUES('demo','Demo Markt');INSERT INTO staff(id,role) VALUES('manager','manager'),('warehouse','warehouse'),('cashier','cashier');INSERT INTO staff_stores VALUES('manager','demo'),('warehouse','demo'),('cashier','demo');INSERT INTO pos_sources VALUES('demo','demo-pos','shelf_only',1);COMMIT;`);
}
if(process.argv.includes("--demo")&&kind==="central"&&Object.hasOwn(config.storeKeyEnvs??{},"demo"))db.prepare("INSERT OR IGNORE INTO central_stores(id,timezone) VALUES('demo','Europe/Berlin')").run();
const server=kind==="local"?localServer(db,config,dir):centralServer(db,config);
if(process.argv.includes("--check")){server.close();db.close();unlock();console.log("SAHIN_CHECK_OK");process.exit(0);}
const stop=kind==="local"&&!recovery?startTransferLoop(db,config):()=>{};
const stopCampaign=kind==="local"&&!recovery?startCampaignLoop(db,config):()=>{};
const stopBackup=recovery?()=>{}:startBackupLoop(db,config,kind);
const stopEmail=kind==="central"&&!recovery?startEmailLoop(db,emailSettings(config)):()=>{};
server.listen(config.port,config.host,()=>console.log("Sahin "+kind+" listening on "+config.host+":"+config.port));
let shuttingDown=false;const shutdown=()=>{if(shuttingDown)return;shuttingDown=true;stop();stopCampaign();stopBackup();stopEmail();server.close(()=>{db.close();unlock();process.exit(0);});};
if(process.argv.includes("--service-child")){const stopFile=resolve(dir,"service.stop");const timer=setInterval(()=>{if(existsSync(stopFile)){clearInterval(timer);rmSync(stopFile,{force:true});shutdown();}},500);timer.unref();}
process.on("SIGINT",shutdown);process.on("SIGTERM",shutdown);
