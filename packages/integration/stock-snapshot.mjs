// Versioned stock transfer contract. CSV is for spreadsheet import, JSON for machines.
import { stockAvailability } from "../core/availability.mjs";
import { requireDay } from "../core/calendar.mjs";
export function buildStockSnapshot({storeId,asOf,capturedAt,products,lots,pendingPosReviews,feed={ready:false,reason:"no_checkpoint",validUntil:null}}){
 requireDay(asOf);
 if(!Number.isSafeInteger(pendingPosReviews)||pendingPosReviews<0)throw Error("INVALID_REVIEW_COUNT");
 const catalog=new Map(products.map(p=>[p.id,p]));
 if(catalog.size!==products.length)throw Error("DUPLICATE_PRODUCT");
 const seen=new Set();
 const rows=lots.map(l=>{
  const p=catalog.get(l.productId);
  if(!p||l.storeId!==storeId||seen.has(l.id))throw Error("INVALID_LOT_SCOPE");
  seen.add(l.id);
  const a=stockAvailability(l,asOf);
  return {lotId:l.id,productId:p.id,gtin:p.gtin??null,internalCode:p.internalCode??null,nameDe:p.nameDe,nameTr:p.nameTr,priceCents:p.priceCents,batchCode:l.batchCode,dateKind:l.dateKind,expiryDate:l.expiryDate,physical:a.physical,held:a.held,available:a.available,blocked:a.blocked,review:a.review,version:l.version,batchVerified:l.batchVerified===true,shelfAvailable:Math.min(a.available,l.shelfQty??0),checkoutAvailable:Math.min(a.available,l.checkoutQty??0),offerEligible:l.batchVerified===true&&a.daysLeft!==null&&a.available>0&&Math.min(a.available,l.checkoutQty??0)>0};
 }).sort((a,b)=>a.lotId.localeCompare(b.lotId));
 return {schemaVersion:2,scope:"full_store_lot_snapshot",storeId,businessDate:asOf,capturedAt,pendingPosReviews,feed,validUntil:feed.validUntil,publicationReady:feed.ready===true&&pendingPosReviews===0,rows};
}
const columns=["lotId","productId","gtin","internalCode","nameDe","nameTr","priceCents","batchCode","dateKind","expiryDate","physical","held","available","blocked","review","version","batchVerified","shelfAvailable","checkoutAvailable","offerEligible"];
function cell(v){
 if(v==null)return '""';
 if(typeof v==="number")return String(v);
 let s=String(v);
 // Prevent spreadsheet formula injection. Import identifier columns as text.
 if(/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;
 return '"'+s.replaceAll('"','""')+'"';
}
export function stockSnapshotCsv(snapshot){
 return "\uFEFF"+[["storeId","businessDate","capturedAt","pendingPosReviews","publicationReady","revision","validUntil",...columns].join(";"),...snapshot.rows.map(r=>[snapshot.storeId,snapshot.businessDate,snapshot.capturedAt,snapshot.pendingPosReviews,String(snapshot.publicationReady),snapshot.revision,snapshot.validUntil,...columns.map(k=>r[k])].map(cell).join(";"))].join("\r\n")+"\r\n";
}
