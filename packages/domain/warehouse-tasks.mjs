// Daily work suggestions / Günlük görevler / Tagesaufgaben.
import { stockAvailability } from "../core/availability.mjs";
import { requireDay } from "../core/calendar.mjs";
export function buildWarehouseTasks({lots,receipts=[],shortages=[],counts=[],replenishments=[],asOf,watchDays=7}){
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
 for(const t of replenishments){
  const eligible=t.rows.filter(l=>stockAvailability({qty:l.qty,heldQty:l.held_qty,dateKind:l.date_kind,expiryDate:l.expiry_date},asOf).available>0);
  const onShelf=eligible.filter(l=>l.kind==="shelf").reduce((s,l)=>s+l.allocated,0);
  const inWarehouse=eligible.filter(l=>l.kind==="warehouse").reduce((s,l)=>s+l.allocated,0);
  if(onShelf<t.min_qty&&inWarehouse>0)add("replenish",t.location_code+":"+t.product_id,3,{quantity:Math.min(t.target_qty-onShelf,inWarehouse),location:t.location_code,productId:t.product_id,onShelf,inWarehouse});
 }
 return tasks.sort((a,b)=>a.priority-b.priority||a.key.localeCompare(b.key));
}
