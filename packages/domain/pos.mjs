// Normalized finalized POS events, never raw keyboard scans as sales.
import { decodeScan, gtinKey, catalogCode } from "./barcode.mjs";
import { positiveInteger } from "../core/quantity.mjs";
import { stockAvailability } from "../core/availability.mjs";
export class PosReview extends Error { constructor(code){super(code);this.code=code;} }
const idOk=s=>typeof s==="string"&&/^[A-Za-z0-9._:-]{1,80}$/.test(s);
// Optional finalized EUR line totals, after discounts and including VAT.
// Omitted fields remain omitted to preserve legacy document fingerprints.
function financialEvidence(line,kind){
 const result={};
 for(const key of ["grossLineCents","discountLineCents"]){
  if(line[key]===undefined||line[key]===null)continue;
  if(!Number.isSafeInteger(line[key])||line[key]<0||line[key]>1000000000000||
     (key==="discountLineCents"&&kind!=="sale"))throw Error("INVALID_POS_LINE");
  result[key]=line[key];
 }
 return result;
}
export function normalizePosEvent(r){
 if(!idOk(r.sourceId)||!idOk(r.externalId)||!["sale","return"].includes(r.kind)||!Array.isArray(r.lines)||r.lines.length<1||r.lines.length>250)throw Error("INVALID_POS_EVENT");
 const seen=new Set();
 return r.lines.map(l=>{
  if(!idOk(l.lineRef)||seen.has(l.lineRef)||!positiveInteger(l.quantity))throw Error("INVALID_POS_LINE");seen.add(l.lineRef);
  if(r.kind==="return"){
   const direct=idOk(l.allocationId),external=idOk(l.originalExternalId)&&idOk(l.originalLineRef);
   if(direct===external||typeof l.batchCode!=="string"||!l.batchCode||l.batchCode.length>80)throw Error("INVALID_RETURN_LINE");
   return {lineRef:l.lineRef,quantity:l.quantity,allocationId:direct?l.allocationId:null,originalExternalId:external?l.originalExternalId:null,originalLineRef:external?l.originalLineRef:null,batchCode:l.batchCode,...financialEvidence(l,r.kind)};
  }
  if(typeof l.barcode!=="string"||!l.barcode||l.barcode.length>256||!["gtin","internal"].includes(l.codeKind??"gtin")||l.batchCode!=null&&(typeof l.batchCode!=="string"||!l.batchCode||l.batchCode.length>80))throw Error("INVALID_SALE_LINE");
  return {lineRef:l.lineRef,quantity:l.quantity,barcode:l.barcode,codeKind:l.codeKind??"gtin",batchCode:l.batchCode??null,...financialEvidence(l,r.kind)};
 });
}
// Build the canonical lookup once per finalized document. Keep every match so
// duplicate canonical codes still produce a review instead of selecting a winner.
export function indexPosProducts(products){
 const gtin=new Map(),internal=new Map();
 const add=(map,key,p)=>{if(key){const list=map.get(key);if(list)list.push(p);else map.set(key,[p]);}};
 for(const p of products){add(gtin,gtinKey(p.gtin),p);add(internal,catalogCode(p.internal_code,"internal")?.key,p);}
 return {gtin,internal};
}
export function resolveProduct(line,products){
 const scan=decodeScan(line.barcode);
 const index=Array.isArray(products)?indexPosProducts(products):products;
 let matches;
 if(line.codeKind==="internal"){
  const key=catalogCode(line.barcode,"internal")?.key;
  matches=key?index.internal.get(key)??[]:[];
 }else{
  if(scan.kind!=="gtin"||!scan.gtin)throw new PosReview("invalid_product_code");
  matches=index.gtin.get(scan.gtin)??[];
 }
 if(matches.length!==1)throw new PosReview(matches.length?"ambiguous_product":"unknown_product");
 if(line.codeKind==="gtin"&&scan.batch&&line.batchCode&&scan.batch!==line.batchCode)throw new PosReview("batch_mismatch");
 return {product:matches[0],batchCode:line.batchCode??(line.codeKind==="gtin"?scan.batch??null:null),dateRaw:line.codeKind==="gtin"?scan.dateRaw??null:null,dateKind:line.codeKind==="gtin"?scan.dateKind??null:null};
}
export function allocateSale({lots,quantity,batchCode,dateRaw,dateKind,asOf,mode}){
 const eligible=lots.filter(l=>{
  if(batchCode&&l.lot_code!==batchCode)return false;
  if(dateRaw&&(l.expiry_date?.slice(2).replaceAll("-","")!==dateRaw||l.date_kind!==dateKind))return false;
  return stockAvailability({qty:l.qty,heldQty:l.held_qty,dateKind:l.date_kind,expiryDate:l.expiry_date},asOf).available>0;
 }).sort((a,b)=>(a.expiry_date??"9999-12-31").localeCompare(b.expiry_date??"9999-12-31")||a.id.localeCompare(b.id));
 const plan=[];let left=quantity;
 for(const l of eligible){
  const sources=[...l.shelves.map(s=>({location:s.location_code,qty:s.qty})),...(mode==="shelf_and_unallocated"?[{location:null,qty:l.unallocated}]:[])];
  for(const source of sources){const qty=Math.min(left,source.qty);if(qty>0){plan.push({lotId:l.id,location:source.location,quantity:qty,basis:batchCode?"confirmed":"estimated"});left-=qty;}if(!left)break;}
  if(!left)break;
 }
 if(left)throw new PosReview("insufficient_eligible_stock");
 return plan;
}
