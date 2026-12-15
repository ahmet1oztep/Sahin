// Historical evidence only: no counterfactual savings, price backfill or campaign attribution.
import { actorFromDb,businessDay,readSnapshot,requireClock } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { requireDay,dayIso } from "../core/calendar.mjs";
import { wasteReport } from "../domain/decision-support.mjs";

const amount=n=>Number.isSafeInteger(n)&&n>=0;
const add=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))throw Error("REPORT_AMOUNT_OVERFLOW");return n;};
function period(){
 return {saleUnits:0,returnUnits:0,saleGrossCents:0,refundCents:0,
  saleUnknownUnits:0,returnUnknownUnits:0,discountCents:0,discountUnknownUnits:0,
  discountedUnits:0,discountedGrossCents:0,discountedUnknownGrossUnits:0,confirmedNearDateUnits:0,unresolvedDocuments:0,
  countMissingUnits:0,countExtraUnits:0,countSettledUnits:0,rejectedAttempts:0,wasteRows:[]};
}
export function commercialEvidence(db,{actorId,storeId,at}){
 requireClock(at);requirePermission(actorFromDb(db,actorId),"analytics.read",storeId);
 return readSnapshot(db,()=>{
  const store=db.prepare("SELECT timezone FROM stores WHERE id=?").get(storeId);
  if(!store)throw Error("STORE_NOT_FOUND");
  const end=requireDay(businessDay(at,store.timezone)),start=end-14;
  const current=period(),prior=period();
  // Wide UTC envelope followed by exact store-calendar filtering (including DST).
  const bounds=[storeId,dayIso(start-1)+"T00:00:00Z",dayIso(end+1)+"T00:00:00Z"];
  const format=new Intl.DateTimeFormat("en-CA",{timeZone:store.timezone,year:"numeric",month:"2-digit",day:"2-digit"});
  const dayOf=value=>{
   const date=new Date(value);
   if(!Number.isFinite(date.getTime()))return null;
   const p=Object.fromEntries(format.formatToParts(date).map(x=>[x.type,x.value]));
   return requireDay(p.year+"-"+p.month+"-"+p.day);
  };
  const group=value=>{const d=dayOf(value);return d===null||d<start||d>=end?null:d>=end-7?current:prior;};
  const events=db.prepare("SELECT e.kind,e.occurred_at,e.payload_json,r.status FROM pos_events e JOIN pos_current_results r ON r.event_id=e.id WHERE e.store_id=? AND julianday(e.occurred_at)>=julianday(?) AND julianday(e.occurred_at)<julianday(?)");
  for(const event of events.iterate(...bounds)){
   const p=group(event.occurred_at);if(!p)continue;
   if(!["posted","reconciled"].includes(event.status)){p.unresolvedDocuments++;continue;}
   for(const line of JSON.parse(event.payload_json).lines){
    const qty=line.quantity,sale=event.kind==="sale";
    const units=sale?"saleUnits":"returnUnits",unknown=sale?"saleUnknownUnits":"returnUnknownUnits",gross=sale?"saleGrossCents":"refundCents";
    p[units]=add(p[units],qty);
    if(amount(line.grossLineCents))p[gross]=add(p[gross],line.grossLineCents);
    else p[unknown]=add(p[unknown],qty);
    if(sale){
     if(amount(line.discountLineCents)){
      p.discountCents=add(p.discountCents,line.discountLineCents);
      if(line.discountLineCents>0){
       p.discountedUnits=add(p.discountedUnits,qty);
       if(amount(line.grossLineCents))p.discountedGrossCents=add(p.discountedGrossCents,line.grossLineCents);
       else p.discountedUnknownGrossUnits=add(p.discountedUnknownGrossUnits,qty);
      }
     }else p.discountUnknownUnits=add(p.discountUnknownUnits,qty);
    }
   }
  }
  const near=db.prepare("SELECT a.qty,e.occurred_at,l.expiry_date FROM pos_allocations a JOIN pos_events e ON e.id=a.event_id JOIN pos_current_results r ON r.event_id=e.id JOIN lots l ON l.id=a.lot_id WHERE e.store_id=? AND r.status='posted' AND a.lot_basis='confirmed' AND l.expiry_date IS NOT NULL AND julianday(e.occurred_at)>=julianday(?) AND julianday(e.occurred_at)<julianday(?)");
  for(const row of near.iterate(...bounds)){
   const p=group(row.occurred_at);if(!p)continue;
   const days=requireDay(row.expiry_date)-dayOf(row.occurred_at);
   if(days>=0&&days<=2)p.confirmedNearDateUnits=add(p.confirmedNearDateUnits,row.qty);
  }
  const waste=db.prepare("SELECT -e.delta qty,e.created_at,w.reason,w.net_cost_cents costCents FROM waste_details w JOIN stock_events e ON e.id=w.event_id JOIN lots l ON l.id=e.lot_id WHERE l.store_id=? AND e.delta<0 AND julianday(e.created_at)>=julianday(?) AND julianday(e.created_at)<julianday(?)");
  for(const row of waste.iterate(...bounds)){const p=group(row.created_at);if(p)p.wasteRows.push(row);}
  const counts=db.prepare("SELECT e.delta,d.at_utc,s.event_id settled FROM count_decisions d JOIN stock_events e ON e.id=d.event_id JOIN lots l ON l.id=e.lot_id LEFT JOIN pos_count_settlements s ON s.count_id=d.count_id WHERE l.store_id=? AND d.decision='approved' AND julianday(d.at_utc)>=julianday(?) AND julianday(d.at_utc)<julianday(?)");
  for(const row of counts.iterate(...bounds)){
   const p=group(row.at_utc);if(!p)continue;
   const key=row.settled?"countSettledUnits":row.delta<0?"countMissingUnits":"countExtraUnits";
   p[key]=add(p[key],Math.abs(row.delta));
  }
  // Rejections count attempts, not additional unique sales.
  const rejected=db.prepare("SELECT at_utc FROM pos_rejections WHERE store_id=? AND julianday(at_utc)>=julianday(?) AND julianday(at_utc)<julianday(?)");
  for(const row of rejected.iterate(...bounds)){const p=group(row.at_utc);if(p)p.rejectedAttempts++;}
  const finish=(p,from,to)=>{
   const {wasteRows,...rest}=p;
   return {...rest,from:dayIso(from),to:dayIso(to),waste:wasteReport(wasteRows),
    recordedNetGrossCents:p.saleUnknownUnits||p.returnUnknownUnits||p.unresolvedDocuments||p.rejectedAttempts||(!p.saleUnits&&!p.returnUnits)?null:add(p.saleGrossCents,-p.refundCents)};
  };
  return {current:finish(current,end-7,end-1),prior:finish(prior,end-14,end-8)};
 });
}
