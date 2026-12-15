// Trusted host must attest upstream completeness, never synthesize a heartbeat.
import { transaction,actorFromDb,requireClock,writeAudit } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
export const MAX_FEED_AGE_MS=300000;
export function recordPosCheckpoint(db,r){
 return transaction(db,()=>{
  requireClock(r.at);const at=new Date(r.at).toISOString();
  const actor=actorFromDb(db,r.actorId);requirePermission(actor,"sale.record",r.storeId);
  const config=db.prepare("SELECT * FROM pos_sources WHERE store_id=?").get(r.storeId);
  if(!config||config.active!==1||config.source_id!==r.sourceId)throw Error("POS_SOURCE_NOT_AUTHORIZED");
  if(typeof r.id!=="string"||!/^[A-Za-z0-9._:-]{1,64}$/.test(r.id)||!Number.isSafeInteger(r.throughSequence)||r.throughSequence<0)throw Error("INVALID_CHECKPOINT");
  const old=db.prepare("SELECT * FROM pos_checkpoints WHERE id=?").get(r.id);
  if(old){if(old.store_id!==r.storeId||old.source_id!==r.sourceId||old.through_seq!==r.throughSequence||old.checked_at!==at)throw Error("CHECKPOINT_CONFLICT");return {replayed:true};}
  const latest=db.prepare("SELECT * FROM pos_checkpoints WHERE store_id=? AND source_id=? ORDER BY checked_at DESC,rowid DESC LIMIT 1").get(r.storeId,r.sourceId);
  if(latest&&(at<latest.checked_at||r.throughSequence<latest.through_seq))throw Error("STALE_CHECKPOINT");
  db.prepare("INSERT INTO pos_checkpoints VALUES(?,?,?,?,?,?)").run(r.id,r.storeId,r.sourceId,r.throughSequence,at,actor.id);
  return {replayed:false};
 });
}
export function feedReadiness(db,storeId,at){
 const source=db.prepare("SELECT * FROM pos_sources WHERE store_id=? AND active=1").get(storeId);
 if(!source)return {ready:false,reason:"no_active_source",validUntil:null};
 const c=db.prepare("SELECT * FROM pos_checkpoints WHERE store_id=? AND source_id=? ORDER BY checked_at DESC,rowid DESC LIMIT 1").get(storeId,source.source_id);
 if(!c)return {ready:false,reason:"no_checkpoint",validUntil:null};
 const age=Date.parse(at)-Date.parse(c.checked_at);
 if(age<0||age>=MAX_FEED_AGE_MS)return {ready:false,reason:"stale_checkpoint",validUntil:null};
 const s=db.prepare("SELECT COUNT(*) n,COALESCE(MAX(seq),0) max FROM pos_sequence WHERE store_id=? AND source_id=?").get(storeId,source.source_id);
 const missing=db.prepare("SELECT COUNT(*) n FROM pos_events e LEFT JOIN pos_sequence q ON q.event_id=e.id WHERE e.store_id=? AND (q.event_id IS NULL OR e.source_id!=?)").get(storeId,source.source_id).n;
 const rejected=db.prepare("SELECT COUNT(*) n FROM pos_rejections r WHERE r.store_id=? AND (r.source_id!=? OR r.sequence IS NULL OR r.reason_code='POS_EVENT_CONFLICT' OR NOT EXISTS(SELECT 1 FROM pos_sequence q JOIN pos_events e ON e.id=q.event_id WHERE q.store_id=r.store_id AND q.source_id=r.source_id AND q.seq=r.sequence AND e.external_id=r.external_ref))").get(storeId,source.source_id).n;
 if(rejected)return {ready:false,reason:"unresolved_rejected_document",validUntil:null};
 if(missing||s.n!==c.through_seq||s.max!==c.through_seq)return {ready:false,reason:"incomplete_sequence",validUntil:null};
 return {ready:true,reason:null,sourceId:source.source_id,throughSequence:c.through_seq,validUntil:new Date(Date.parse(c.checked_at)+MAX_FEED_AGE_MS).toISOString()};
}
export function markBatchUncertain(db,storeId,productId){
 db.prepare("INSERT INTO batch_uncertainty VALUES(?,?,1) ON CONFLICT(store_id,product_id) DO UPDATE SET revision=revision+1").run(storeId,productId);
}
export function verifyBatch(db,r){
 return transaction(db,()=>{
  requireClock(r.at);
  const l=db.prepare("SELECT * FROM lots WHERE id=?").get(r.lotId);
  if(!l)throw Error("LOT_NOT_FOUND");
  const actor=actorFromDb(db,r.actorId);requirePermission(actor,"stock.adjust",l.store_id);
  if(typeof r.id!=="string"||!/^[A-Za-z0-9._-]{1,64}$/.test(r.id)||l.version!==r.expectedVersion||l.qty!==r.physical||r.batchCode!==l.lot_code||r.expiryDate!==l.expiry_date)throw Error("BATCH_VERIFICATION_MISMATCH");
  const u=db.prepare("SELECT revision FROM batch_uncertainty WHERE store_id=? AND product_id=?").get(l.store_id,l.product_id)?.revision??0;
  db.prepare("INSERT INTO batch_verifications VALUES(?,?,?,?,?,?,?)").run(r.id,l.id,l.version,u,l.qty,actor.id,r.at);
  writeAudit(db,auditEvent({id:"batch:"+r.id,actor,action:"stock.adjust",storeId:l.store_id,targetId:l.id,at:r.at,after:{quantity:l.qty,status:"batch_verified"},correlationId:r.id}));
  return {verified:true};
 });
}
