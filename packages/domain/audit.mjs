// Audit event contract. Persist with the related business mutation in one transaction.
import {requirePermission} from "./permissions.mjs";
const actions=Object.freeze({"receipt.create":"receipt","receipt.reject":"receipt","receipt.close":"receipt","stock.hold":"lot","stock.release":"lot","stock.move":"lot","stock.dispose":"lot","stock.supplier_return":"lot","receipt.approve":"receipt","stock.receive":"lot","stock.count":"lot","stock.adjust":"lot","sale.record":"sale","sale.reconcile":"sale","campaign.propose":"campaign","campaign.approve":"campaign","campaign.publish":"campaign","campaign.cancel":"campaign","settings.manage":"settings","users.manage":"user","stores.manage":"store"});
const allowedFields=new Set(["quantity","priceCents","discountPercent","status","role","active","storeId","mode","expiryDate","dateKind","reasonCode","heldQty","fromLocation","toLocation"]);
function safeSnapshot(value){
 if(value==null)return null;
 if(typeof value!=="object"||Array.isArray(value))throw Error("INVALID_SNAPSHOT");
 const out={};for(const [key,val] of Object.entries(value)){
 if(!allowedFields.has(key))throw Error("UNAPPROVED_AUDIT_FIELD");
 if(val!==null&&typeof val!=="boolean"&&!(typeof val==="number"&&Number.isSafeInteger(val))&&!(typeof val==="string"&&val.length<=100))throw Error("INVALID_AUDIT_VALUE");
 out[key]=val;}return Object.freeze(out);
}
export function auditEvent({id,actor,action,storeId,targetId,at,before=null,after=null,correlationId=null}){
 if(!Object.hasOwn(actions,action))throw Error("UNKNOWN_ACTION");
 requirePermission(actor,action==="receipt.create"?"stock.receive":action,storeId);
 if(![id,targetId].every(x=>typeof x==="string"&&x.length>0&&x.length<=100)||typeof at!=="string"||!Number.isFinite(Date.parse(at))||!at.endsWith("Z")||(correlationId!==null&&(typeof correlationId!=="string"||correlationId.length>100)))throw Error("INVALID_AUDIT_EVENT");
 return Object.freeze({id,actorId:actor.id,storeId,action,targetType:actions[action],targetId,at,before:safeSnapshot(before),after:safeSnapshot(after),correlationId});
}
