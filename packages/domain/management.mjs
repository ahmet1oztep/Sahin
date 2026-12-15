// Management metrics / Yönetim göstergeleri / Kennzahlen.
const DAY=86400000;
function day(value){if(!/^\d{4}-\d{2}-\d{2}$/.test(value))throw Error("Invalid calendar date");const n=Date.parse(value+"T00:00:00Z");if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==value)throw Error("Invalid calendar date");return n/DAY;}
const count=(v)=>Number.isSafeInteger(v)&&v>=0;
function checkCount(v){if(!count(v))throw Error("Invalid quantity");return v;}
const round=v=>Math.round(v*100)/100;
export const defaultPolicy={watchDays:7,discountRules:[{days:1,percent:50},{days:2,percent:30}]};
export function demandRate(history,asOf,window=28,minDays=7){
 const end=day(asOf), seen=new Set();let sold=0,observed=0,excluded=0;
 for(const r of history){const d=day(r.date);if(d>=end||d<end-window)continue;if(seen.has(d))throw Error("Duplicate daily observation");seen.add(d);
 checkCount(r.sold);if(r.complete!==true||r.inStockAllDay!==true||r.open!==true||r.promotion!==false){excluded++;continue;}observed++;sold+=r.sold;}
 return {unitsPerDay:observed>=minDays?round(sold/observed):null,observedDays:observed,excludedDays:excluded,missingDays:window-seen.size};
}
export function managementReport({products,lots,history,asOf,policy=defaultPolicy}){
 const now=day(asOf);checkCount(policy.watchDays);const ids=new Set(),lotIds=new Set(),out=[];
 for(const product of products){
 if(ids.has(product.id))throw Error("Duplicate product");ids.add(product.id);checkCount(product.priceCents);
 const batch=lots.filter(l=>l.productId===product.id).map(l=>{if(lotIds.has(l.id))throw Error("Duplicate lot");lotIds.add(l.id);checkCount(l.qty);if(!["MHD","USE"].includes(l.dateKind))throw Error("Unknown date kind");return {...l,daysLeft:l.expiryDate==null?null:day(l.expiryDate)-now};});
 const rate=demandRate(history.filter(h=>h.productId===product.id),asOf);
 const total=batch.reduce((s,l)=>s+l.qty,0),blocked=batch.filter(l=>l.daysLeft!==null&&l.daysLeft<0&&l.dateKind==="USE").reduce((s,l)=>s+l.qty,0),review=batch.filter(l=>l.daysLeft===null||(l.daysLeft<0&&l.dateKind==="MHD")).reduce((s,l)=>s+l.qty,0);
 const available=total-blocked-review;
 let allocated=0;const dated=batch.filter(l=>l.qty>0&&l.daysLeft!==null&&l.daysLeft>=0).sort((a,b)=>a.daysLeft-b.daysLeft||a.id.localeCompare(b.id));
 const expiring=[];for(const l of dated){const capacity=rate.unitsPerDay===null?null:Math.max(0,rate.unitsPerDay*l.daysLeft-allocated);const expected=capacity===null?null:Math.min(l.qty,capacity);if(expected!==null)allocated+=expected;
 if(l.daysLeft>policy.watchDays)continue;const atRisk=expected===null?null:Math.max(0,l.qty-Math.floor(expected));const rule=policy.discountRules.filter(r=>l.daysLeft<=r.days).sort((a,b)=>a.days-b.days)[0];
 expiring.push({id:l.id,qty:l.qty,daysLeft:l.daysLeft,dateKind:l.dateKind,atRisk,discountSuggestion:atRisk>0&&rule?rule.percent:null});}
 out.push({id:product.id,priceCents:product.priceCents,total,available,blocked,review,outOfStock:total===0,unavailable:available===0,expiringUnits:expiring.reduce((s,l)=>s+l.qty,0),expiring,rate,coverageDays:rate.unitsPerDay>0?round(available/rate.unitsPerDay):null});
 }
 if(lots.some(l=>!ids.has(l.productId))||history.some(h=>!ids.has(h.productId)))throw Error("Unknown product");
 return out;
}
// Only a sale-completed, fully observed lot can be reported as sold through.
export function soldThrough({receivedDate,closedDate,receivedQty,soldQty,otherOutQty=0,complete=false}){checkCount(receivedQty);checkCount(soldQty);checkCount(otherOutQty);const elapsed=day(closedDate)-day(receivedDate);if(elapsed<0)throw Error("Invalid close date");if(!complete||!receivedQty||otherOutQty!==0||soldQty!==receivedQty)return null;return {calendarDays:elapsed+1,units:receivedQty,unitsPerDay:round(receivedQty/(elapsed+1))};}
