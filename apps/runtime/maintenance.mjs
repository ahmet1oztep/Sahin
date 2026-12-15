// Operator console. Delegates to independent recovery, credential and configuration modules.
import {existsSync,readFileSync,writeFileSync,readdirSync,statSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {createInterface} from 'node:readline/promises';
import {saveCentralProduct,linkInternalProduct} from '../../packages/storage/central-catalog.mjs';
import {openDatabase} from './database.mjs';
import {emailSettings} from './email-channel.mjs';
import {atomicConfig} from './config-store.mjs';
import {staffMaintenance} from './staff-maintenance.mjs';
import {restoreOffline,finishRecovery} from './recovery.mjs';
export {lockRuntime} from './runtime-lock.mjs';
export {staffMaintenance,restoreOffline,finishRecovery};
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
   let r;
   try{r=restoreOffline(kind,dir,config,filename);}catch(error){
    if(error.message!=="RECOVERY_EVIDENCE_REQUIRED")throw error;
    console.log("Original DB unreadable. Use only verified POS and central high-water evidence. Publication remains blocked.");
    const path=await ask("Evidence JSON file path (blank = cancel)");if(!path)throw Error("CANCELLED");
    const evidence=JSON.parse(readFileSync(resolve(path),"utf8"));
    if(kind==="local"){evidence.ownerId=await ask("Owner ID");evidence.ownerToken=await ask("Owner token (private console)");}
    if(await ask("Confirm the independent evidence is complete: VERIFIED")!=="VERIFIED")throw Error("CANCELLED");
    evidence.confirmed=true;r=restoreOffline(kind,dir,config,filename,{evidence});
   }console.log("RESTORE_OK "+r.archive+"\nRECOVERY_PENDING: reconcile POS and central revisions before resuming.");return;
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
