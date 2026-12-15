import { transaction,actorFromDb,requireClock,writeAudit } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
import { randomUUID } from "node:crypto";
export function setShelfTarget(db,{actorId,storeId,location,productId,min,target,at}){
 return transaction(db,()=>{
  requireClock(at);const actor=actorFromDb(db,actorId);requirePermission(actor,"settings.manage",storeId);
  if(!Number.isSafeInteger(min)||!Number.isSafeInteger(target)||min<0||target<min)throw Error("INVALID_TARGET");
  if(!db.prepare("SELECT code FROM store_locations WHERE store_id=? AND code=? AND kind='shelf' AND active=1").get(storeId,location))throw Error("UNKNOWN_SHELF");
  db.prepare("INSERT INTO shelf_targets VALUES(?,?,?,?,?) ON CONFLICT(store_id,location_code,product_id) DO UPDATE SET min_qty=excluded.min_qty,target_qty=excluded.target_qty").run(storeId,location,productId,min,target);
  writeAudit(db,auditEvent({id:randomUUID(),actor,action:"settings.manage",storeId,targetId:location,at,after:{quantity:target,status:"shelf_target"}}));
  return {min,target};
 });
}
