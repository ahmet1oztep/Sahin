// Daily work suggestions / Günlük görevler / Tagesaufgaben.
import { stockAvailability } from "../core/availability.mjs";
import { requireDay } from "../core/calendar.mjs";
export function buildWarehouseTasks({lots,receipts=[],shortages=[],counts=[],asOf,watchDays=7}){
 requireDay(asOf);
 if(!Number.isSafeInteger(watchDays)||watchDays<0||watchDays>90)throw Error("INVALID_POLICY");
 const tasks=[];
 const add=(kind,id,priority,details)=>tasks.push({key:kind+":"+id,kind,targetId:id,priority,...details});
 for(const l of lots){
  if(l.qty===0)continue;
  const a=stockAvailability(l,asOf);
  if(a.held>0)add("review_hold",l.id,1,{quantity:a.held,version:l.version});
  if(a.blocked>0||a.review>0)add("date_review",l.id,a.blocked>0?1:2,{quantity:a.blocked+a.review,expiryDate:l.expiryDate,version:l.version});
  if(a.available>0&&a.daysLeft!==null&&a.daysLeft<=watchDays)add("expiry_check",l.id,a.daysLeft<=1?1:3,{quantity:a.available,expiryDate:l.expiryDate,version:l.version});
  if(a.available>0&&l.unallocated>0)add("putaway",l.id,4,{quantity:Math.min(l.unallocated,a.available),version:l.version});
 }
 for(const r of receipts)add(r.pending?"receipt_review":"receipt_close",r.id,2,{quantity:r.pending});
 for(const s of shortages)add("shortage_followup",s.line_id,3,{quantity:s.remaining_qty});
 for(const c of counts)add("count_review",c.id,2,{quantity:Math.abs(c.physical_qty-c.recorded_qty)});
 return tasks.sort((a,b)=>a.priority-b.priority||a.key.localeCompare(b.key));
}
