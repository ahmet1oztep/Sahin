// Receipt checks / Mal kabul / Wareneingang.
import {requirePermission} from "./permissions.mjs";
import {decodeScan,gtinKey,catalogCode} from "./barcode.mjs";
import {finding} from "./incidents.mjs";
import { calendarDay as day } from "../core/calendar.mjs";
import { positiveInteger as positive } from "../core/quantity.mjs";
export function validateReceiptLine({actor,storeId,expected,observed,asOf,policy={minShelfDays:3,quantityFactor:3,priceFactor:2}}){
 requirePermission(actor,"stock.receive",storeId);if(day(asOf)===null||!expected?.productId||!observed)throw Error("INVALID_INPUT");
 if(!Number.isSafeInteger(policy.minShelfDays)||policy.minShelfDays<0||!Number.isFinite(policy.quantityFactor)||policy.quantityFactor<1||!Number.isFinite(policy.priceFactor)||policy.priceFactor<1)throw Error("INVALID_POLICY");
 const f=[];const add=c=>{if(!f.some(x=>x.code===c))f.push(finding(c));};
 const scan=decodeScan(observed.barcode,{symbology:observed.symbology});
 if(expected.barcodeKind==="internal"){
   const key=catalogCode(expected.internalCode,"internal"),actual=catalogCode(observed.barcode,"internal");
   if(!key)throw Error("INVALID_CATALOG_CODE");
   if(!actual||actual.key!==key.key)add("wrong_product");
 }else{
   const key=gtinKey(expected.gtin);
   if(!key)throw Error("INVALID_CATALOG_GTIN");
   if(scan.kind==="invalid")add("invalid_barcode");
   else if(scan.kind!=="gtin"||!scan.gtin)add("unknown_barcode");
   else if(scan.gtin!==key)add("wrong_product");
 }
 let qty=observed.quantity;
 if(observed.unit==="case"){
 if(!positive(expected.unitsPerCase)||!positive(qty))throw Error("INVALID_QUANTITY");
 const caseScan=decodeScan(observed.caseBarcode);
 const caseKey=gtinKey(expected.caseGtin);
 if(!caseKey||caseScan.kind!=="gtin"||caseScan.gtin!==caseKey)add("case_mismatch");
 qty*=expected.unitsPerCase;
 if(!positive(qty))throw Error("INVALID_QUANTITY");
 }else if(observed.unit!=="each"||!positive(qty))throw Error("INVALID_QUANTITY");
 const declaredQuantity=qty;
 if(observed.countedUnits!=null){
   if(!Number.isSafeInteger(observed.countedUnits)||observed.countedUnits<0)throw Error("INVALID_COUNT");
   if(observed.countedUnits!==qty)add("quantity_difference");
   qty=observed.countedUnits;
 }
 if(positive(expected.expectedQty)&&qty!==expected.expectedQty){add("quantity_difference");if(qty>=expected.expectedQty*policy.quantityFactor)add("quantity_anomaly");}
 if(!["MHD","USE","NONE","UNKNOWN"].includes(expected.dateKind))throw Error("INVALID_DATE_KIND");
 if(typeof observed.batchCode!=="string"||!observed.batchCode.trim()||observed.batchCode.length>80)add("date_uncertain");
 const days=day(observed.expiryDate)===null?null:day(observed.expiryDate)-day(asOf);
 if(expected.dateKind==="UNKNOWN")add("date_uncertain");
 else if(expected.dateKind==="NONE"){
   if(observed.expiryDate!=null||scan.dateKind)add("date_uncertain");
 }else{
   if(days===null||observed.dateConfirmed!==true)add("date_uncertain");
   if(scan.dateKind&&scan.dateKind!==expected.dateKind)add("date_uncertain");
   if(scan.dateRaw&&days!==null&&scan.dateRaw!==observed.expiryDate.slice(2).replaceAll("-",""))add("date_uncertain");
   if(days!==null){if(days<0)add(expected.dateKind==="USE"?"expired_use":"expired_mhd");else if(days<policy.minShelfDays)add("short_shelf_life");}
 }
 if(scan.batch&&scan.batch!==observed.batchCode)add("date_uncertain");
 if(observed.netCostCents!=null&&(!Number.isSafeInteger(observed.netCostCents)||observed.netCostCents<0))throw Error("INVALID_COST");
 if(positive(expected.lastCostCents)&&observed.netCostCents!=null&&observed.netCostCents>=expected.lastCostCents*policy.priceFactor)add("price_anomaly");
 return {quantity:qty,declaredQuantity,daysLeft:days,findings:f,canAccept:f.length===0&&qty>0,requiresReview:f.some(x=>x.route!=="local"),physicalContentsVerified:observed.countedUnits!=null};
}
// Approval cannot turn a wrong item or unsafe date into accepted inventory.
export function planReceipt({actor,storeId,deliveryId,lineId,expected,observed,asOf,policy,approval=null,receiptVersion=null,lineVersion=null}){
 const v=validateReceiptLine({actor,storeId,expected,observed,asOf,policy});
 if(![deliveryId,lineId].every(x=>typeof x==="string"&&/^[A-Za-z0-9._-]{1,80}$/.test(x)))throw Error("INVALID_ID");
 const nonOverride=new Set(["invalid_barcode","unknown_barcode","wrong_product","case_mismatch","date_uncertain","expired_use","expired_mhd"]);
 if(v.quantity===0||v.findings.some(x=>nonOverride.has(x.code)))return {...v,status:"blocked",event:null};
 if(v.findings.length){if(!approval)return {...v,status:"awaiting_approval",event:null};requirePermission(approval.actor,"receipt.approve",storeId);
 if(!Number.isSafeInteger(receiptVersion)||receiptVersion<1||!Number.isSafeInteger(lineVersion)||lineVersion<1||approval.receiptVersion!==receiptVersion||approval.lineVersion!==lineVersion||approval.approvedOn!==asOf)throw Error("STALE_APPROVAL");
 const codes=v.findings.map(x=>x.code).sort().join(",");if(approval.deliveryId!==deliveryId||approval.lineId!==lineId||approval.quantity!==v.quantity||approval.codes!==codes||approval.expiryDate!==observed.expiryDate||approval.batchCode!==observed.batchCode||approval.productId!==expected.productId||approval.netCostCents!==(observed.netCostCents??null)||approval.storeId!==storeId||approval.dateKind!==expected.dateKind||approval.declaredQuantity!==v.declaredQuantity||approval.countedUnits!==(observed.countedUnits??null))throw Error("APPROVAL_MISMATCH");}
 return {...v,status:"ready",event:{id:"receipt:"+deliveryId+":"+lineId,kind:"RECEIPT",storeId,productId:expected.productId,batchCode:observed.batchCode,expiryDate:observed.expiryDate??null,dateKind:expected.dateKind,delta:v.quantity,actorId:actor.id,approvedBy:approval?.actor?.id??null}};
}
