// Management metrics / Yönetim göstergeleri / Kennzahlen.
import { requireDay as day } from "../core/calendar.mjs";
import { requireQuantity as checkCount, round2 as round } from "../core/quantity.mjs";
import { stockAvailability } from "../core/availability.mjs";
import { defaultPolicy, validateExpiryPolicy, expiryDiscountSuggestion } from "../core/expiry-discount.mjs";
export { defaultPolicy };
export function demandRate(history,asOf,window=28,minDays=7){
 if(!Number.isSafeInteger(window)||!Number.isSafeInteger(minDays)||minDays<1||window<minDays)throw Error("INVALID_WINDOW");
 const end=day(asOf), seen=new Set();let sold=0,observed=0,excluded=0;
 for(const r of history){const d=day(r.date);if(d>=end||d<end-window)continue;if(seen.has(d))throw Error("Duplicate daily observation");seen.add(d);
 checkCount(r.sold);if(r.complete!==true||r.inStockAllDay!==true||r.open!==true||r.promotion!==false){excluded++;continue;}observed++;sold+=r.sold;}
 return {unitsPerDay:observed>=minDays?round(sold/observed):null,observedDays:observed,excludedDays:excluded,missingDays:window-seen.size};
}
export function managementReport({products,lots,history,asOf,policy=defaultPolicy}){
 day(asOf);validateExpiryPolicy(policy);
 const ids=new Set(),lotIds=new Set(),out=[];
 const index=rows=>{const map=new Map();for(const r of rows){if(!map.has(r.productId))map.set(r.productId,[]);map.get(r.productId).push(r);}return map;};
 const lotIndex=index(lots),historyIndex=index(history);
 const scopes=new Set([...lots,...history].map(r=>r.storeId).filter(v=>v!=null));if(scopes.size>1)throw Error("MIXED_STORES");
 for(const product of products){
 if(ids.has(product.id))throw Error("Duplicate product");ids.add(product.id);checkCount(product.priceCents);
 const batch=(lotIndex.get(product.id)??[]).map(l=>{if(lotIds.has(l.id))throw Error("Duplicate lot");lotIds.add(l.id);checkCount(l.qty);return {...l,...stockAvailability(l,asOf)};});
 const rate=demandRate(historyIndex.get(product.id)??[],asOf);
 const total=batch.reduce((s,l)=>s+l.physical,0),blocked=batch.reduce((s,l)=>s+l.blocked,0),review=batch.reduce((s,l)=>s+l.review,0),held=batch.reduce((s,l)=>s+l.held,0);
 const available=batch.reduce((s,l)=>s+l.available,0);
 let allocated=0;const dated=batch.filter(l=>l.available>0&&l.daysLeft!==null).sort((a,b)=>a.daysLeft-b.daysLeft||a.id.localeCompare(b.id));
 const expiring=[];for(const l of dated){const capacity=rate.unitsPerDay===null?null:Math.max(0,rate.unitsPerDay*l.daysLeft-allocated);const expected=capacity===null?null:Math.min(l.available,capacity);if(expected!==null)allocated+=expected;
 if(l.daysLeft>policy.watchDays)continue;const atRisk=expected===null?null:Math.max(0,l.available-Math.floor(expected));
 expiring.push({id:l.id,qty:l.available,daysLeft:l.daysLeft,dateKind:l.dateKind,atRisk,discountSuggestion:expiryDiscountSuggestion(l.daysLeft,atRisk,policy)});}
 out.push({id:product.id,priceCents:product.priceCents,total,available,blocked,review,held,outOfStock:total===0,unavailable:available===0,expiringUnits:expiring.reduce((s,l)=>s+l.qty,0),expiring,rate,coverageDays:rate.unitsPerDay>0?round(available/rate.unitsPerDay):null});
 }
 if(lots.some(l=>!ids.has(l.productId))||history.some(h=>!ids.has(h.productId)))throw Error("Unknown product");
 return out;
}
// Only a sale-completed, fully observed lot can be reported as sold through.
export function soldThrough({receivedDate,closedDate,receivedQty,soldQty,otherOutQty=0,complete=false}){checkCount(receivedQty);checkCount(soldQty);checkCount(otherOutQty);const elapsed=day(closedDate)-day(receivedDate);if(elapsed<0)throw Error("Invalid close date");if(!complete||!receivedQty||otherOutQty!==0||soldQty!==receivedQty)return null;return {calendarDays:elapsed+1,units:receivedQty,unitsPerDay:round(receivedQty/(elapsed+1))};}
