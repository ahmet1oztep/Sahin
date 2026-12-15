// Receipt checks / Mal kabul / Wareneingang.
import {requirePermission} from "./permissions.mjs";
import {decodeScan,gtinKey} from "./barcode.mjs";
import {finding} from "./incidents.mjs";
const positive=n=>Number.isSafeInteger(n)&&n>0;
const day=s=>{if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))return null;const n=Date.parse(s+"T00:00:00Z");return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===s?n/86400000:null;};
export function validateReceiptLine({actor,storeId,expected,observed,asOf,policy={minShelfDays:3,quantityFactor:3,priceFactor:2}}){
 requirePermission(actor,"stock.receive",storeId);if(day(asOf)===null||!expected?.productId||!observed)throw Error("INVALID_INPUT");
 const f=[];const add=c=>{if(!f.some(x=>x.code===c))f.push(finding(c));};
 const scan=decodeScan(observed.barcode,{symbology:observed.symbology});const key=gtinKey(expected.gtin);
 if(!key)throw Error("INVALID_CATALOG_GTIN");
 if(scan.kind==="invalid")add("invalid_barcode");
 else if(scan.kind!=="gtin"||!scan.gtin)add("unknown_barcode");
 else if(scan.gtin!==key)add("wrong_product");
 let qty=observed.quantity;
 if(observed.unit==="case"){
 if(!positive(expected.unitsPerCase)||!positive(qty))throw Error("INVALID_QUANTITY");
 const caseScan=decodeScan(observed.caseBarcode);
 const caseKey=gtinKey(expected.caseGtin);
 if(!caseKey||caseScan.kind!=="gtin"||caseScan.gtin!==caseKey)add("case_mismatch");
 qty*=expected.unitsPerCase;
 if(!positive(qty))throw Error("INVALID_QUANTITY");
 }else if(observed.unit!=="each"||!positive(qty))throw Error("INVALID_QUANTITY");
 if(Number.isSafeInteger(observed.countedUnits)&&observed.countedUnits!==qty)add("quantity_difference");
 if(positive(expected.expectedQty)&&qty!==expected.expectedQty){add("quantity_difference");if(qty>=expected.expectedQty*policy.quantityFactor)add("quantity_anomaly");}
 if(expected.dateKind!=="MHD"&&expected.dateKind!=="USE")throw Error("INVALID_DATE_KIND");
 if(!observed.batchCode||typeof observed.batchCode!=="string"||observed.batchCode.length>80||day(observed.expiryDate)===null||observed.dateConfirmed!==true)add("date_uncertain");
 const days=day(observed.expiryDate)===null?null:day(observed.expiryDate)-day(asOf);
 if(scan.batch&&scan.batch!==observed.batchCode)add("date_uncertain");
 if(scan.dateKind&&scan.dateKind!==expected.dateKind)add("date_uncertain");
 if(scan.dateRaw&&day(observed.expiryDate)!==null&&scan.dateRaw!==observed.expiryDate.slice(2).replaceAll("-",""))add("date_uncertain");
 if(days!==null){if(days<0)add(expected.dateKind==="USE"?"expired_use":"expired_mhd");else if(days<policy.minShelfDays)add("short_shelf_life");}
 if(observed.netCostCents!=null&&(!Number.isSafeInteger(observed.netCostCents)||observed.netCostCents<0))throw Error("INVALID_COST");
 if(positive(expected.lastCostCents)&&observed.netCostCents!=null&&observed.netCostCents>=expected.lastCostCents*policy.priceFactor)add("price_anomaly");
 return {quantity:qty,daysLeft:days,findings:f,canAccept:f.length===0,requiresReview:f.some(x=>x.route!=="local"),physicalContentsVerified:Number.isSafeInteger(observed.countedUnits)&&observed.countedUnits===qty};
}
// Approval cannot turn a wrong item or unsafe date into accepted inventory.
export function planReceipt({actor,storeId,deliveryId,lineId,expected,observed,asOf,policy,approval=null}){
 const v=validateReceiptLine({actor,storeId,expected,observed,asOf,policy});
 if(![deliveryId,lineId].every(x=>typeof x==="string"&&/^[A-Za-z0-9._-]{1,80}$/.test(x)))throw Error("INVALID_ID");
 const nonOverride=new Set(["invalid_barcode","unknown_barcode","wrong_product","case_mismatch","date_uncertain","expired_use","expired_mhd"]);
 if(v.findings.some(x=>nonOverride.has(x.code)))return {...v,status:"blocked",event:null};
 if(v.findings.length){if(!approval)return {...v,status:"awaiting_approval",event:null};requirePermission(approval.actor,"receipt.approve",storeId);
 const codes=v.findings.map(x=>x.code).sort().join(",");if(approval.deliveryId!==deliveryId||approval.lineId!==lineId||approval.quantity!==v.quantity||approval.codes!==codes||approval.expiryDate!==observed.expiryDate||approval.batchCode!==observed.batchCode||approval.productId!==expected.productId||approval.netCostCents!==(observed.netCostCents??null))throw Error("APPROVAL_MISMATCH");}
 return {...v,status:"ready",event:{id:"receipt:"+deliveryId+":"+lineId,kind:"RECEIPT",storeId,productId:expected.productId,batchCode:observed.batchCode,expiryDate:observed.expiryDate,dateKind:expected.dateKind,delta:v.quantity,actorId:actor.id,approvedBy:approval?.actor?.id??null}};
}
