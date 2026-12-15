// Decision support / Karar desteği / Entscheidungshilfe.
import {demandRate} from "./management.mjs";
const round=n=>Math.round(n*100)/100;
const count=(v,name)=>{if(!Number.isSafeInteger(v)||v<0)throw Error("Invalid "+name);return v;};
const sum=(rows,key)=>rows.reduce((n,r)=>n+count(r[key],key),0);
const dateNumber=s=>{if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error("Invalid date");const n=Date.parse(s+"T00:00:00Z");if(!Number.isFinite(n)||new Date(n).toISOString().slice(0,10)!==s)throw Error("Invalid date");return n/86400000;};
const iso=n=>new Date(n*86400000).toISOString().slice(0,10);
export function priceAndMargin({priceCents,costCents=null,vatBasisPoints=null,discountPercent=0}){
 count(priceCents,"price");if(!Number.isFinite(discountPercent)||discountPercent<0||discountPercent>100)throw Error("Invalid discount");
 const discountedPriceCents=Math.round(priceCents*(100-discountPercent)/100);
 if(costCents===null||vatBasisPoints===null)return {priceCents,discountedPriceCents,netRevenueCents:null,grossProfitCents:null,marginPercent:null,belowCost:null};
 count(costCents,"net cost");count(vatBasisPoints,"VAT");
 const netRevenueCents=Math.round(discountedPriceCents*10000/(10000+vatBasisPoints));
 const grossProfitCents=netRevenueCents-costCents;
 return {priceCents,discountedPriceCents,netRevenueCents,grossProfitCents,marginPercent:netRevenueCents?round(100*grossProfitCents/netRevenueCents):null,belowCost:grossProfitCents<0};
}
export function wasteReport(rows){
 let knownCostCents=0,unknownCostUnits=0;const byReason={};
 for(const r of rows){const qty=count(r.qty,"waste qty");if(!["expiry","damage","other"].includes(r.reason))throw Error("Invalid waste reason");
 const group=byReason[r.reason]??={units:0,knownCostCents:0,unknownCostUnits:0};group.units+=qty;
 if(r.costCents==null){unknownCostUnits+=qty;group.unknownCostUnits+=qty;}else{const value=count(r.costCents,"cost")*qty;knownCostCents+=value;group.knownCostCents+=value;}}
 return {units:sum(rows,"qty"),knownCostCents,unknownCostUnits,totalCostCents:unknownCostUnits?null:knownCostCents,byReason};
}
export function reorderAdvice({dailyDemand,available,onOrder=0,leadDays,reviewDays=1,safetyUnits=0,shelfLifeDays=null}){
 for(const [k,v] of Object.entries({available,onOrder,leadDays,reviewDays,safetyUnits}))count(v,k);
 if(dailyDemand===null)return {status:"insufficient_history",suggestedQty:null};
 if(!Number.isFinite(dailyDemand)||dailyDemand<0)throw Error("Invalid demand");
 if(shelfLifeDays!==null)count(shelfLifeDays,"shelf life");
 const position=available+onOrder, target=Math.ceil(dailyDemand*(leadDays+reviewDays))+safetyUnits;
 const uncovered=Math.max(0,target-position);
 // Conservative cap; shelf life measured at delivery, not at order.
 const cap=shelfLifeDays===null?null:Math.max(0,Math.floor(dailyDemand*shelfLifeDays)-position);
 return {status:uncovered===0?"no_order":cap!==null&&cap<uncovered?"shelf_life_limited":"review_order",suggestedQty:cap===null?uncovered:Math.min(cap,uncovered),target,position,shelfLifeCap:cap,estimatedCoverageDays:dailyDemand?round(available/dailyDemand):null};
}
export function stockDiscrepancy({recorded,physical,costCents=null}){count(recorded,"recorded");count(physical,"physical");const difference=physical-recorded;return {difference,missingUnits:Math.max(0,-difference),extraUnits:Math.max(0,difference),missingCostCents:costCents===null?null:Math.max(0,-difference)*count(costCents,"cost")};}
export function supplierReport(rows){
 let timely=0,leadTotal=0,leadN=0,shelfTotal=0,shelfN=0,scheduled=0;const suppliers=new Set();
 for(const r of rows){if(r.supplierId)suppliers.add(r.supplierId);if(suppliers.size>1)throw Error("One supplier per report");
 const ordered=dateNumber(r.orderedDate),received=dateNumber(r.receivedDate);if(received<ordered)throw Error("Receipt before order");leadTotal+=received-ordered;leadN++;
 if(r.promisedDate!=null){scheduled++;if(received<=dateNumber(r.promisedDate))timely++;}
 if(r.expiryDate!=null){shelfTotal+=dateNumber(r.expiryDate)-received;shelfN++;}}
 return {deliveries:leadN,averageLeadDays:leadN?round(leadTotal/leadN):null,onTimePercent:scheduled?round(timely*100/scheduled):null,scheduledDeliveries:scheduled,averageRemainingShelfDays:shelfN?round(shelfTotal/shelfN):null,datedDeliveries:shelfN};
}
function eligible(r){return r.complete===true&&r.open===true&&r.inStockAllDay===true;}
export function promotionComparison(rows,{minDays=7}={}){
 count(minDays,"min days");if(!minDays)throw Error("Invalid min days");const seen=new Set();const groups={regular:[],promotion:[]};
 for(const r of rows){dateNumber(r.date);if(seen.has(r.date))throw Error("Duplicate daily observation");seen.add(r.date);count(r.sold,"sold");if(!eligible(r)||typeof r.promotion!=="boolean")continue;groups[r.promotion?"promotion":"regular"].push(r);}
 const stats=rs=>({days:rs.length,unitsPerDay:rs.length>=minDays?round(sum(rs,"sold")/rs.length):null});
 const regular=stats(groups.regular),promotion=stats(groups.promotion);
 return {regular,promotion,observedLiftPercent:regular.unitsPerDay>0&&promotion.unitsPerDay!==null?round(100*(promotion.unitsPerDay/regular.unitsPerDay-1)):null,causal:false};
}
export function seasonalSignal(history,asOf,{window=28,minDays=14}={}){
 const end=dateNumber(asOf);count(window,"window");count(minDays,"min days");if(window<minDays||minDays<1)throw Error("Invalid observation window");
 const current=demandRate(history,asOf,window,minDays), prior=[];
 const year=Number(asOf.slice(0,4)),month=Number(asOf.slice(5,7)),date=Number(asOf.slice(8,10));
 for(const yearsBack of [1,2]){
 const last=new Date(Date.UTC(year-yearsBack,month,0)).getUTCDate();
 const anchor=new Date(Date.UTC(year-yearsBack,month-1,Math.min(date,last))).toISOString().slice(0,10);
 const near=demandRate(history,anchor,window,minDays),before=demandRate(history,iso(dateNumber(anchor)-window),window,minDays);
 prior.push({year:year-yearsBack,near,before,change:near.unitsPerDay!==null&&before.unitsPerDay>0?round(100*(near.unitsPerDay/before.unitsPerDay-1)):null});}
 const previous=demandRate(history,iso(end-window),window,minDays);
 const change=current.unitsPerDay!==null&&previous.unitsPerDay>0?round(100*(current.unitsPerDay/previous.unitsPerDay-1)):null;
 const comparable=prior.every(p=>p.change!==null);let signal="insufficient_history";
 if(comparable&&change!==null){const same=prior.every(p=>p.change<=-20)&&change<=-20;signal=same?"recurring_slowdown":change<=-20?"recent_slowdown":"no_clear_slowdown";}
 return {signal,current,previous,changePercent:change,prior,causal:false};
}
export function priceHistory(entries,asOf){
 const end=dateNumber(asOf),seen=new Set();const rows=entries.map(r=>{const d=dateNumber(r.effectiveDate);count(r.priceCents,"price");if(seen.has(d))throw Error("Duplicate price date");seen.add(d);return {...r,d};}).filter(r=>r.d<=end).sort((a,b)=>b.d-a.d);
 return {current:rows[0]?.priceCents??null,previous:rows[1]?.priceCents??null,lastChangeDate:rows[0]?.effectiveDate??null,history:rows.map(({d,...r})=>r)};
}
