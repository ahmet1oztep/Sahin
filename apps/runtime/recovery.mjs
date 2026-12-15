// Backup validation, high-water evidence, quarantine and explicitly verified re-entry.
import {existsSync,mkdirSync,copyFileSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {DatabaseSync} from 'node:sqlite';
import {openDatabase} from './database.mjs';
import {atomicConfig} from './config-store.mjs';
import {equalSecret} from './http.mjs';
import {transaction} from '../../packages/storage/db-helpers.mjs';
import {feedReadiness} from '../../packages/storage/pos-integrity.mjs';
import {cancelExpiryCampaign} from '../../packages/storage/expiry-campaign-service.mjs';
function verifyDb(path,kind,config){
 const db=new DatabaseSync(path,{readOnly:true});
 try{
  if(![1,2].includes(db.prepare("PRAGMA user_version").get().user_version)||db.prepare("PRAGMA integrity_check").get().integrity_check!=="ok"||db.prepare("PRAGMA foreign_key_check").all().length)throw Error("BACKUP_INVALID");
  if(kind==="local"&&!db.prepare("SELECT id FROM stores WHERE id=?").get(config.storeId))throw Error("BACKUP_SCOPE_MISMATCH");
  if(kind==="central"){const expected=Object.keys(config.storeKeyFiles??config.storeKeyEnvs??{}).sort(),actual=db.prepare("SELECT id FROM central_stores ORDER BY id").all().map(x=>x.id);if(JSON.stringify(expected)!==JSON.stringify(actual))throw Error("BACKUP_SCOPE_MISMATCH");}
 }finally{db.close();}
}
/**
 * Read trusted recovery bounds from the original database or an independently
 * reconciled operator evidence file. Unknown bounds never authorize publication.
 */
function externalBaseline(db,kind,config,evidence){
 const safe=x=>Number.isSafeInteger(x)&&x>=0&&x<Number.MAX_SAFE_INTEGER;
 if(!evidence||evidence.confirmed!==true||typeof evidence.reference!=="string"||!evidence.reference.trim()||evidence.reference.length>500)throw Error("RECOVERY_EVIDENCE_REQUIRED");
 if(kind==="local"){
  const source=db.prepare("SELECT source_id FROM pos_sources WHERE store_id=? AND active=1").get(config.storeId)?.source_id;
  const pos=config.credentials.find(c=>c.kind==="pos"&&c.sourceId===source);
  const owner=config.credentials.find(c=>c.kind==="staff"&&c.actorId===evidence.ownerId&&equalSecret(evidence.ownerToken,c.token));
  const ownerRow=db.prepare("SELECT s.id,s.role,s.active FROM staff s JOIN staff_stores ss ON ss.staff_id=s.id WHERE s.id=? AND ss.store_id=?").get(evidence.ownerId,config.storeId);
  const machine=db.prepare("SELECT s.id,s.role,s.active FROM staff s JOIN staff_stores ss ON ss.staff_id=s.id WHERE s.id=? AND ss.store_id=?").get(pos?.actorId??"",config.storeId);
  if(!source||!pos||!owner||ownerRow?.role!=="owner"||ownerRow.active!==1||machine?.role!=="cashier"||machine.active!==1||evidence.source!==source||!safe(evidence.throughSequence)||!safe(evidence.revision))throw Error("RECOVERY_EVIDENCE_INVALID");
  const throughSequence=Math.max(evidence.throughSequence,db.prepare("SELECT COALESCE(MAX(seq),0) n FROM pos_sequence WHERE store_id=?").get(config.storeId).n);
  const revision=Math.max(evidence.revision,config.exportRevisionFloor??0,db.prepare("SELECT COALESCE(MAX(revision),0) n FROM stock_export_revisions WHERE store_id=?").get(config.storeId).n);
  // Only owner and source machine stay active; other identities require explicit re-enablement.
  return {source,throughSequence,revision,staff:[ownerRow,machine],externalEvidence:evidence.reference};
 }
 const ids=db.prepare("SELECT id FROM central_stores WHERE active=1 ORDER BY id").all().map(x=>x.id);
 if(!Array.isArray(evidence.stores)||!Array.isArray(evidence.sources)||evidence.stores.length!==ids.length||new Set(evidence.stores.map(s=>s.id)).size!==ids.length)throw Error("RECOVERY_EVIDENCE_INVALID");
 const stores=ids.map(id=>{
  const row=evidence.stores.find(x=>x.id===id);
  if(!row||!safe(row.revision))throw Error("RECOVERY_EVIDENCE_INVALID");
  return {id,revision:Math.max(row.revision,db.prepare("SELECT COALESCE(MAX(revision),0) n FROM central_snapshots WHERE store_id=?").get(id).n)};
 });
 const bySource=new Map(db.prepare("SELECT * FROM central_source_highwater").all().map(x=>[JSON.stringify([x.store_id,x.source_id]),x]));
 for(const s of evidence.sources){
  if(!ids.includes(s.store_id)||typeof s.source_id!=="string"||!s.source_id||s.source_id.length>80||!safe(s.through_seq))throw Error("RECOVERY_EVIDENCE_INVALID");
  const k=JSON.stringify([s.store_id,s.source_id]),prior=bySource.get(k);
  bySource.set(k,{store_id:s.store_id,source_id:s.source_id,through_seq:Math.max(s.through_seq,prior?.through_seq??0)});
 }
 if(ids.some(id=>!evidence.sources.some(s=>s.store_id===id)))throw Error("RECOVERY_EVIDENCE_INVALID");
 return {stores,sources:[...bySource.values()],externalEvidence:evidence.reference};
}

export function restoreOffline(kind,dir,config,backup,{evidence=null}={}){
 if(!["local","central"].includes(kind)||!config.backupDir)throw Error("BACKUP_NOT_CONFIGURED");
 if(!new RegExp("^"+kind+"-\\d{4}-\\d{2}-\\d{2}\\.sqlite$").test(backup))throw Error("INVALID_BACKUP_NAME");
 const source=join(config.backupDir,backup),target=join(dir,kind+".sqlite");
 verifyDb(source,kind,config);const staged=join(dir,".restore-"+randomUUID()+".sqlite");
 const archive=join(dir,"recovery-"+randomUUID());mkdirSync(archive,{mode:0o700});
 try{
  copyFileSync(source,staged);verifyDb(staged,kind,config);
  // Preserve config and original complete DB before replacing. No automatic feed resume.
  copyFileSync(join(dir,"config.json"),join(archive,"config.json"));
  let baseline,db;
  try{
   if(!existsSync(target))throw Error("ORIGINAL_DATABASE_MISSING");
   db=openDatabase(target,kind);
   const checkpoint=db.prepare("PRAGMA wal_checkpoint(TRUNCATE)").get();if(checkpoint.busy)throw Error("DATABASE_BUSY");
   if(kind==="local"){
    const source=db.prepare("SELECT source_id FROM pos_sources WHERE store_id=? AND active=1").get(config.storeId)?.source_id??null;
    baseline={source,throughSequence:db.prepare("SELECT COALESCE(MAX(seq),0) n FROM pos_sequence WHERE store_id=?").get(config.storeId).n,revision:Math.max(config.exportRevisionFloor??0,db.prepare("SELECT COALESCE(MAX(revision),0) n FROM stock_export_revisions WHERE store_id=?").get(config.storeId).n),staff:db.prepare("SELECT id,role,active FROM staff").all()};
   }else baseline={stores:db.prepare("SELECT c.id,COALESCE(MAX(s.revision),0) revision FROM central_stores c LEFT JOIN central_snapshots s ON s.store_id=c.id WHERE c.active=1 GROUP BY c.id").all(),sources:db.prepare("SELECT * FROM central_source_highwater").all()};
  }catch(error){
   if(error.message==="DATABASE_BUSY")throw error;
   if(!evidence)throw Error("RECOVERY_EVIDENCE_REQUIRED");
   const verified=new DatabaseSync(staged,{readOnly:true});
   try{baseline=externalBaseline(verified,kind,config,evidence);}finally{verified.close();}
  }finally{db?.close();}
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
