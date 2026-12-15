import { randomUUID } from "node:crypto";
import { adaptPosDocument } from "../integration/pos-json.mjs";
import { ingestPosEvent } from "./pos-service.mjs";
import { transaction,actorFromDb,requireClock,outbox } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
const safeRef=x=>typeof x==="string"&&/^[A-Za-z0-9._:-]{1,80}$/.test(x)?x:null;
const validationErrors=new Set(["INVALID_DOCUMENT","INVALID_POS_EVENT","INVALID_POS_LINE","INVALID_RETURN_LINE","INVALID_SALE_LINE","INVALID_SEQUENCE","INVALID_CLOCK","POS_EVENT_CONFLICT"]);
export function importPosDocument(db,document,trustedContext){
 try{
  const result=adaptPosDocument(document,trustedContext);
  if(result.ignored)return result;
  return ingestPosEvent(db,result.event);
 }catch(e){
  if(!validationErrors.has(e.message))throw e;
  return transaction(db,()=>{
   const c=trustedContext??{};requireClock(c.at);
   const actor=actorFromDb(db,c.actorId);requirePermission(actor,"sale.record",c.storeId);
   const source=db.prepare("SELECT * FROM pos_sources WHERE store_id=? AND source_id=? AND active=1").get(c.storeId,c.sourceId);
   if(!source)throw Error("POS_SOURCE_NOT_AUTHORIZED");
   const ref=safeRef(document?.id),seq=Number.isSafeInteger(document?.sequence)&&document.sequence>0?document.sequence:null;
   const id=randomUUID();
   db.prepare("INSERT INTO pos_rejections VALUES(?,?,?,?,?,?,?,?)").run(id,c.storeId,c.sourceId,ref,seq,e.message,actor.id,c.at);
   outbox(db,{id:"pos-rejected:"+id,storeId:c.storeId,type:"pos.rejected",targetId:id,payload:{id,reason:e.message},at:c.at});
   return {status:"rejected",reason:e.message,rejectionId:id};
  });
 }
}
