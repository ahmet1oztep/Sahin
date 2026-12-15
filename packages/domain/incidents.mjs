// Shared incident lifecycle / Hata yönetimi / Störungsmanagement.
import {requirePermission} from "./permissions.mjs";
const sourcePermissions=Object.freeze({receipt:"stock.receive",sale:"sale.record",campaign:"campaign.propose",count:"stock.count",integration:"settings.manage"});
const validId=s=>typeof s==="string"&&s.length>0&&s.length<=100;
const validTime=s=>typeof s==="string"&&s.endsWith("Z")&&Number.isFinite(Date.parse(s));
function sourcePermission(source){if(!Object.hasOwn(sourcePermissions,source))throw Error("INVALID_SOURCE");return sourcePermissions[source];}
const definitions=Object.freeze({
 invalid_barcode:["warning","local","retry"],unknown_barcode:["warning","local","identify"],wrong_product:["critical","review","separate"],case_mismatch:["critical","review","separate"],quantity_difference:["warning","review","recount"],duplicate_delivery:["critical","manager","check_existing"],expired_use:["critical","manager","reject"],expired_mhd:["critical","manager","quarantine"],short_shelf_life:["warning","review","confirm"],date_uncertain:["warning","local","verify_date"],price_anomaly:["warning","review","verify_price"],quantity_anomaly:["warning","review","recount"],unauthorized:["critical","security","stop"],connection_lost:["warning","local","queue"],count_difference:["warning","review","recount"]
});
export function finding(code){if(!Object.hasOwn(definitions,code))throw Error("UNKNOWN_ISSUE");const [severity,route,nextAction]=definitions[code];return {code,severity,route,nextAction};}
export function openIssue({id,actor,storeId,deliveryId=null,source="receipt",sourceId=deliveryId,code,at}){
  requirePermission(actor,sourcePermission(source),storeId);
  if(code==="unauthorized")throw Error("SYSTEM_EVENT_REQUIRED");
  if(!validId(id)||!validId(sourceId)||!validTime(at))throw Error("INVALID_ISSUE");
  return {id,storeId,deliveryId:source==="receipt"?sourceId:null,source,sourceId,...finding(code),status:"detected",openedBy:actor.id,openedAt:at,version:1};
}
const transitions={detected:["investigating","awaiting_approval","resolved","rejected"],investigating:["awaiting_approval","resolved","rejected"],awaiting_approval:["resolved","rejected","investigating"]};
export function transitionIssue({actor,issue,to,expectedVersion,reasonCode,at}){
 if(!["owner","manager"].includes(actor?.role))requirePermission(actor,sourcePermission(issue.source??"receipt"),issue.storeId);else requirePermission(actor,"incident.manage",issue.storeId);
 if(!Number.isSafeInteger(expectedVersion)||issue.version!==expectedVersion)throw Error("STALE_VERSION");
 if(!transitions[issue.status]?.includes(to)||!["rescanned","recounted","corrected","accepted_difference","rejected_goods","escalated","review"].includes(reasonCode)||!validTime(at))throw Error("INVALID_TRANSITION");
 if((issue.status==="awaiting_approval"||issue.route==="manager"||issue.route==="security"||reasonCode==="accepted_difference")&&["resolved","rejected","investigating"].includes(to))requirePermission(actor,"incident.manage",issue.storeId);
 if(issue.code==="expired_use"&&to==="resolved"&&reasonCode!=="rejected_goods")throw Error("EXPIRED_USE");
 return {...issue,status:to,version:issue.version+1,lastActorId:actor.id,lastReasonCode:reasonCode,updatedAt:at};
}
export function managerQueue(issues,storeId,actor){requirePermission(actor,"incident.read",storeId);return issues.filter(i=>i.storeId===storeId&&!["resolved","rejected"].includes(i.status)&&(i.route==="manager"||i.route==="security"||i.status==="awaiting_approval")).sort((a,b)=>a.openedAt.localeCompare(b.openedAt));}
export function issueSummary(issues,storeId,actor){requirePermission(actor,"incident.read",storeId);const scoped=issues.filter(i=>i.storeId===storeId);const byCode={};for(const i of scoped)byCode[i.code]=(byCode[i.code]||0)+1;return {total:scoped.length,open:scoped.filter(i=>!["resolved","rejected"].includes(i.status)).length,byCode};}
