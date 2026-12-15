import { feedReadiness } from "../../packages/storage/pos-integrity.mjs";
import { cancelExpiryCampaign } from "../../packages/storage/expiry-campaign-service.mjs";
import { equalSecret } from "./http.mjs";
import { saveCentralProduct,linkInternalProduct } from "../../packages/storage/central-catalog.mjs";
import { statSync } from "node:fs";
// Offline administrator maintenance. No remote administration or credential disclosure in logs.
import { existsSync,mkdirSync,readFileSync,writeFileSync,renameSync,rmSync,copyFileSync,readdirSync } from "node:fs";
import { resolve,join } from "node:path";
import { randomUUID,randomBytes } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createInterface } from "node:readline/promises";
import { emailSettings } from "./email-channel.mjs";
import { openDatabase } from "./database.mjs";
import { transaction } from "../../packages/storage/db-helpers.mjs";
export function lockRuntime(dir){
 const path=join(dir,"runtime.lock");mkdirSync(dir,{recursive:true});
 try{writeFileSync(path,String(process.pid),{flag:"wx",mode:0o600});}catch(e){
  if(e.code!=="EEXIST")throw e;
  const pid=Number(readFileSync(path,"utf8"));if(!Number.isSafeInteger(pid)||pid<=0)throw Error("RUNTIME_LOCK_REVIEW");
  try{process.kill(pid,0);throw Error("RUNTIME_RUNNING");}catch(err){if(err.code!=="ESRCH")throw err;}
  // Stale locks are deliberately not reclaimed automatically: avoid racing another installer.
  throw Error("STALE_RUNTIME_LOCK_REVIEW");
 }
 const unlock=()=>{try{if(readFileSync(path,"utf8")===String(process.pid))rmSync(path);}catch{}};
 process.once("exit",unlock);return ()=>{process.removeListener("exit",unlock);unlock();};
}
function atomicConfig(dir,cfg){
 const tmp=join(dir,".config-"+randomUUID()+".json");try{writeFileSync(tmp,JSON.stringify(cfg,null,2),{flag:"wx",mode:0o600});renameSync(tmp,join(dir,"config.json"));}finally{rmSync(tmp,{force:true});}
}
export function staffMaintenance(db,dir,config,{ownerId,ownerToken,action,actorId,role}){
 const owner=config.credentials.find(c=>c.kind==="staff"&&c.actorId===ownerId&&c.token===ownerToken);
 const scope=db.prepare("SELECT s.role,s.active FROM staff s JOIN staff_stores x ON x.staff_id=s.id WHERE s.id=? AND x.store_id=?").get(ownerId,config.storeId);
 if(!owner||scope?.role!=="owner"||scope.active!==1)throw Error("FORBIDDEN");
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(actorId??"")||!["add","rotate","disable","enable"].includes(action))throw Error("INVALID_STAFF");
 const old=config.credentials.find(c=>c.actorId===actorId);
 const row=db.prepare("SELECT s.role,s.active FROM staff s JOIN staff_stores x ON x.staff_id=s.id WHERE s.id=? AND x.store_id=?").get(actorId,config.storeId);
 if(old?.kind==="pos"||actorId===ownerId&&action==="disable"||actorId===config.transfer?.actorId&&action==="disable")throw Error("PROTECTED_ACCOUNT");
 const token=randomBytes(32).toString("hex"),next={...config,credentials:[...config.credentials]};
 if(action==="add"){
  if(old||!["manager","warehouse","cashier","auditor"].includes(role)||row&&row.role!==role)throw Error("INVALID_STAFF");
  // DB first: failure to save config leaves a non-authenticating row, retry can finish it.
  transaction(db,()=>{if(!row){db.prepare("INSERT INTO staff(id,role) VALUES(?,?)").run(actorId,role);db.prepare("INSERT INTO staff_stores VALUES(?,?)").run(actorId,config.storeId);}});
  next.credentials.push({kind:"staff",actorId,token});
 }else{
  if(!old||!row)throw Error("STAFF_NOT_FOUND");
  if(action==="rotate")next.credentials=next.credentials.map(c=>c.actorId===actorId?{...c,token}:c);
  else db.prepare("UPDATE staff SET active=? WHERE id=?").run(action==="enable"?1:0,actorId);
 }
 if(["add","rotate"].includes(action))atomicConfig(dir,next);
 db.prepare("INSERT INTO audit_events(id,actor_id,store_id,action,target_type,target_id,at_utc,after_json) VALUES(?,?,?,?,?,?,?,?)").run(randomUUID(),ownerId,config.storeId,"users.manage","staff",actorId,new Date().toISOString(),JSON.stringify({operation:action}));
 return {actorId,token:["add","rotate"].includes(action)?token:null};
}
function verifyDb(path,kind,config){
 const db=new DatabaseSync(path,{readOnly:true});
 try{
  if(![1,2].includes(db.prepare("PRAGMA user_version").get().user_version)||db.prepare("PRAGMA integrity_check").get().integrity_check!=="ok"||db.prepare("PRAGMA foreign_key_check").all().length)throw Error("BACKUP_INVALID");
  if(kind==="local"&&!db.prepare("SELECT id FROM stores WHERE id=?").get(config.storeId))throw Error("BACKUP_SCOPE_MISMATCH");
  if(kind==="central"){const expected=Object.keys(config.storeKeyFiles??config.storeKeyEnvs??{}).sort(),actual=db.prepare("SELECT id FROM central_stores ORDER BY id").all().map(x=>x.id);if(JSON.stringify(expected)!==JSON.stringify(actual))throw Error("BACKUP_SCOPE_MISMATCH");}
 }finally{db.close();}
}
export function restoreOffline(kind,dir,config,backup){
 if(!["local","central"].includes(kind)||!config.backupDir)throw Error("BACKUP_NOT_CONFIGURED");
 if(!new RegExp("^"+kind+"-\\d{4}-\\d{2}-\\d{2}\\.sqlite$").test(backup))throw Error("INVALID_BACKUP_NAME");
 const source=join(config.backupDir,backup),target=join(dir,kind+".sqlite");
 verifyDb(source,kind,config);const staged=join(dir,".restore-"+randomUUID()+".sqlite");
 const archive=join(dir,"recovery-"+randomUUID());mkdirSync(archive,{mode:0o700});
 try{
  copyFileSync(source,staged);verifyDb(staged,kind,config);
  // Preserve config and original complete DB before replacing. No automatic feed resume.
  copyFileSync(join(dir,"config.json"),join(archive,"config.json"));
  const db=openDatabase(target,kind);let baseline;
  try{
   const checkpoint=db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();if(checkpoint.busy)throw Error("DATABASE_BUSY");
   if(kind==="local"){
    const source=db.prepare("SELECT source_id FROM pos_sources WHERE store_id=? AND active=1").get(config.storeId)?.source_id??null;
    baseline={source,throughSequence:db.prepare("SELECT COALESCE(MAX(seq),0) n FROM pos_sequence WHERE store_id=?").get(config.storeId).n,revision:Math.max(config.exportRevisionFloor??0,db.prepare("SELECT COALESCE(MAX(revision),0) n FROM stock_export_revisions WHERE store_id=?").get(config.storeId).n),staff:db.prepare("SELECT id,role,active FROM staff").all()};
   }else baseline={stores:db.prepare("SELECT c.id,COALESCE(MAX(s.revision),0) revision FROM central_stores c LEFT JOIN central_snapshots s ON s.store_id=c.id WHERE c.active=1 GROUP BY c.id").all(),sources:db.prepare("SELECT * FROM central_source_highwater").all()};
  }finally{db.close();}
  for(const suffix of ["","-wal","-shm"])if(existsSync(target+suffix))copyFileSync(target+suffix,join(archive,kind+".sqlite"+suffix));
  atomicConfig(dir,{...config,recoveryPending:true,recovery:{startedAt:new Date().toISOString(),baseline,archive},...(kind==="central"&&config.email?{email:{...config.email,enabled:false}}:{})});
  for(const suffix of ["-wal","-shm"])rmSync(target+suffix,{force:true});
  renameSync(staged,target);
  const restored=openDatabase(target,kind);
  try{transaction(restored,()=>{
   if(kind==="local"){
    // Never silently reactivate a staff identity disabled or changed since the backup.
    const old=new Map(baseline.staff.map(x=>[x.id,x]));
    for(const row of restored.prepare("SELECT id,role,active FROM staff").all()){
     const now=old.get(row.id);if(!now||now.active!==1||now.role!==row.role)restored.prepare("UPDATE staff SET active=0 WHERE id=?").run(row.id);
    }
   }else{
    for(const s of baseline.sources)restored.prepare("INSERT INTO central_source_highwater VALUES(?,?,?) ON CONFLICT(store_id,source_id) DO UPDATE SET through_seq=MAX(through_seq,excluded.through_seq)").run(s.store_id,s.source_id,s.through_seq);
    // A backup may predate opt-out: require fresh consent, do not restore marketing permission.
    restored.exec("UPDATE offer_subscriptions SET active=0,consent_revision=consent_revision+1 WHERE active=1; UPDATE offer_notifications SET state='cancelled' WHERE state='pending'");
    if(restored.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='email_contacts'").get())restored.prepare("UPDATE email_contacts SET withdrawn_at=?,nonce=lower(hex(randomblob(24)))").run(new Date().toISOString());
   }
  });}finally{restored.close();}
  return {archive,recoveryPending:true};
 }finally{rmSync(staged,{force:true});}
}
export function finishRecovery(db,kind,dir,config,{confirmed,ownerId,ownerToken,at=new Date().toISOString()}={}){
 if(!config.recoveryPending||!config.recovery?.baseline||confirmed!==true)throw Error("RECOVERY_CONFIRMATION_REQUIRED");
 const {baseline,startedAt}=config.recovery;
 if(db.prepare("PRAGMA integrity_check").get().integrity_check!=="ok"||db.prepare("PRAGMA foreign_key_check").all().length)throw Error("DATABASE_CHECK_FAILED");
 let next={...config,recoveryPending:false};
 if(kind==="local"){
  const credential=config.credentials.find(c=>c.kind==="staff"&&c.actorId===ownerId&&equalSecret(ownerToken,c.token));
  const owner=db.prepare("SELECT s.role,s.active FROM staff s JOIN staff_stores x ON x.staff_id=s.id WHERE s.id=? AND x.store_id=?").get(ownerId,config.storeId);
  if(!credential||owner?.role!=="owner"||owner.active!==1)throw Error("FORBIDDEN");
  const feed=feedReadiness(db,config.storeId,at),latest=db.prepare("SELECT checked_at FROM pos_checkpoints WHERE store_id=? ORDER BY checked_at DESC,rowid DESC LIMIT 1").get(config.storeId);
  if(!feed.ready||feed.sourceId!==baseline.source||feed.throughSequence<baseline.throughSequence||!latest||Date.parse(latest.checked_at)<Date.parse(startedAt))throw Error("RECOVERY_POS_NOT_RECONCILED");
  if(db.prepare("SELECT COUNT(*) n FROM pos_events e JOIN pos_current_results r ON e.id=r.event_id WHERE e.store_id=? AND r.status='review'").get(config.storeId).n)throw Error("RECOVERY_POS_REVIEW_PENDING");
  for(const c of db.prepare("SELECT id FROM campaigns WHERE store_id=? AND status IN('pending','approved','published')").all(config.storeId))cancelExpiryCampaign(db,{actorId:ownerId,storeId:config.storeId,campaignId:c.id,at});
  next.exportRevisionFloor=Math.max(config.exportRevisionFloor??0,baseline.revision);
  db.prepare("INSERT INTO audit_events(id,actor_id,store_id,action,target_type,target_id,at_utc,after_json) VALUES(?,?,?,?,?,?,?,?)").run(randomUUID(),ownerId,config.storeId,"settings.manage","recovery",config.storeId,at,JSON.stringify({physicalInventoryConfirmed:true,throughSequence:feed.throughSequence,exportRevisionFloor:next.exportRevisionFloor}));
 }else if(kind==="central"){
  for(const s of baseline.stores){
   const latest=db.prepare("SELECT revision,captured_at FROM central_snapshots WHERE store_id=? ORDER BY revision DESC LIMIT 1").get(s.id);
   if(!latest||latest.revision<=s.revision||Date.parse(latest.captured_at)<Date.parse(startedAt))throw Error("RECOVERY_SNAPSHOT_REQUIRED");
  }
 }else throw Error("INVALID_RUNTIME_KIND");
 next={...next,recoveryCompletedAt:at};atomicConfig(dir,next);return {ready:true};
}
export function inspectInstall(db,kind,config){
 const checks={database:db.prepare("PRAGMA integrity_check").get().integrity_check==="ok",foreignKeys:!db.prepare("PRAGMA foreign_key_check").all().length,recovery:!config.recoveryPending,tls:["127.0.0.1","::1"].includes(config.host??"127.0.0.1")||!!(config.tlsKey&&config.tlsCert&&existsSync(config.tlsKey)&&existsSync(config.tlsCert))};
 if(kind==="local"){
  checks.store=!!db.prepare("SELECT id FROM stores WHERE id=?").get(config.storeId);
  checks.catalog=db.prepare("SELECT COUNT(*) n FROM products").get().n>0;
  checks.locations=db.prepare("SELECT COUNT(*) n FROM store_locations WHERE store_id=? AND active=1").get(config.storeId).n>0;
  checks.posConfigured=!!db.prepare("SELECT source_id FROM pos_sources WHERE store_id=? AND active=1").get(config.storeId)&&config.credentials.some(c=>c.kind==="pos");
  checks.transferConfigured=!!(config.transfer?.endpoint&&config.transfer.keyFile&&existsSync(config.transfer.keyFile));
 }else checks.storeKeys=Object.values(config.storeKeyFiles??{}).length>0&&Object.values(config.storeKeyFiles??{}).every(p=>existsSync(p));
 return checks;
}
export async function maintenanceWizard(kind,dir,config){
 if(!process.stdin.isTTY)throw Error("INTERACTIVE_MAINTENANCE_REQUIRED");
 const rl=createInterface({input:process.stdin,output:process.stdout}),ask=async q=>(await rl.question(q+": ")).trim();
 try{
  console.log("SAHIN | Bakım / Wartung\n1 Kurulum denetimi / Prüfung\n2 Yedekten geri yükle / Wiederherstellen\n3 Personel / Personal\n4 Merkez e-posta / E-Mail konfigurieren\n5 Merkez ürün fotoğrafı / Produktfoto\n6 Kurtarma tamamla / Wiederaufnahme");
  const action=await ask("Seçim / Auswahl");
  if(action==="2"){
   const backups=readdirSync(config.backupDir??join(dir,"backups")).filter(x=>x.startsWith(kind+"-")&&x.endsWith(".sqlite"));console.log(backups.join("\n"));
   const filename=await ask("Yedek adı / Sicherung");if(await ask("Sunucular ve POS durduruldu, geri yüklemeyi onayla: RESTORE")!=="RESTORE")throw Error("CANCELLED");
   const r=restoreOffline(kind,dir,config,filename);console.log("RESTORE_OK "+r.archive+"\nRECOVERY_PENDING: reconcile POS and central revisions before resuming.");return;
  }
  if(action==="4"&&kind==="central"){
   if(await ask("E-posta kanalını etkinleştir / Aktivieren (EVET/JA)")!=="EVET")throw Error("CANCELLED");
   const c={enabled:true,publicOrigin:await ask("Müşteri sitesinin HTTPS adresi"),from:await ask("Doğrulanmış gönderici e-posta"),privacyUrl:await ask("Gizlilik bildirimi HTTPS adresi"),apiKeyFile:resolve(await ask("Resend API anahtar dosyası"))};
   c.consentKeyFile=join(dir,"consent.key");if(!existsSync(c.consentKeyFile))writeFileSync(c.consentKeyFile,randomBytes(32).toString("hex"),{flag:"wx",mode:0o600});
   emailSettings({email:c});atomicConfig(dir,{...config,email:c});console.log("EMAIL_CONFIGURED: provider credentials not live-tested.");return;
  }
  const db=openDatabase(join(dir,kind+".sqlite"),kind);
  try{
   if(action==="6"){
    const ownerId=kind==="local"?await ask("Owner ID"):null,ownerToken=kind==="local"?await ask("Owner token (private console)"):null;
    const confirmed=(await ask(kind==="local"?"Fiziksel stok sayımı, POS tekrar aktarımı, personel ve fiyatlar kontrol edildi: RESUME":"Şubelerden yeni imzalı stok alındı, gizlilik ve fotoğraflar kontrol edildi: RESUME"))==="RESUME";
    finishRecovery(db,kind,dir,config,{confirmed,ownerId,ownerToken});console.log("RECOVERY_COMPLETE");return;
   }
   if(action==="5"&&kind==="central"){
    const productId=await ask("Merkezi ürün kodu"),gtin=await ask("GTIN (barkodsuz ise boş bırak)"),filename=await ask("Ürün fotoğrafı dosya adı (.png/.jpg/.jpeg/.webp; boş = fotoğraf yok)");
    if(filename){if(!/^[A-Za-z0-9_-]{1,100}\.(png|jpg|jpeg|webp)$/.test(filename)||!config.productImagesDir)throw Error("INVALID_IMAGE_PATH");const file=join(config.productImagesDir,filename);if(!statSync(file).isFile()||statSync(file).size>5*1024*1024)throw Error("INVALID_IMAGE_FILE");}
    if(!["EVET","JA"].includes((await ask("Kaydı onayla (EVET/JA)")).toUpperCase()))throw Error("CANCELLED");
    saveCentralProduct(db,{id:productId,gtin:gtin||null,imagePath:filename?"/images/products/"+filename:null});
    if(!gtin){const storeId=await ask("Şube kodu"),localProductId=await ask("Yerel ürün kodu"),internalCode=await ask("Dahili barkod");linkInternalProduct(db,{storeId,localProductId,internalCode,centralProductId:productId});}
    console.log("CATALOG_OK");return;
   }
   if(action==="1"){console.log(JSON.stringify(inspectInstall(db,kind,config),null,2));return;}
   if(action==="3"&&kind==="local"){
    const ownerId=await ask("Owner ID"),ownerToken=await ask("Owner token (private console)"),operation=await ask("add / rotate / disable / enable"),actorId=await ask("Personel ID"),role=operation==="add"?await ask("manager / warehouse / cashier / auditor"):null;
    const r=staffMaintenance(db,dir,config,{ownerId,ownerToken,action:operation,actorId,role});console.log("STAFF_OK "+r.actorId);if(r.token)console.log("Private new token: "+r.token);return;
   }
   throw Error("INVALID_SELECTION");
  }finally{db.close();}
 }finally{rl.close();}
}
