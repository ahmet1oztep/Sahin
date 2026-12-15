// Read-only manager projection. Financial amounts are evidence, not predicted profit.
// Stock readiness controls publication; uncertain inventory never becomes a promised sale.
import { readSnapshot } from "./db-helpers.mjs";
import { requireDay } from "../core/calendar.mjs";
import { expiryDiscountSuggestion } from "../core/expiry-discount.mjs";
import { priceAndMargin, stockDiscrepancy, wasteReport } from "../domain/decision-support.mjs";
import { readStockModel } from "./stock-read-model.mjs";
import { knownUnitCost } from "./receipt-costs.mjs";
import { countReviewQueue } from "./count-service.mjs";
import { dailyTasks } from "./task-service.mjs";
import { actorFromDb,businessDay } from "./db-helpers.mjs";
import { can,requirePermission } from "../domain/permissions.mjs";

/** Returns actionable risk, recorded waste, count discrepancies, and campaign decisions. */
export function managerDecisions(db,{actorId,storeId,at}){
 const actor=actorFromDb(db,actorId);
 requirePermission(actor,"analytics.read",storeId);
 // dailyTasks owns its own read transaction; do not nest SQLite transactions.
 const tasks=can(actor,"task.read",storeId)?dailyTasks(db,{actorId,storeId,at}).tasks:[];
 return readSnapshot(db,()=>{
  const store=db.prepare("SELECT timezone FROM stores WHERE id=?").get(storeId);
  if(!store)throw Error("STORE_NOT_FOUND");
  const asOf=businessDay(at,store.timezone),model=readStockModel(db,{storeId,asOf,at});
  const risk=[],summary={units:0,knownCostCents:0,unknownCostUnits:0,suggestedGrossCents:0,suggestedUnits:0};
  for(const row of model.rows){
   if(row.expiryDate===null||row.physical===0)continue;
   const days=requireDay(row.expiryDate)-requireDay(asOf),units=row.available+row.blocked+row.review;
   if(days>2||units===0)continue;
   const cost=knownUnitCost(db,row.lotId);
   summary.units+=units;
   if(cost===null)summary.unknownCostUnits+=units;else summary.knownCostCents+=units*cost;
   const percent=model.publicationReady&&row.offerEligible?expiryDiscountSuggestion(days,row.checkoutAvailable):null;
   const vat=db.prepare("SELECT vat_basis_points FROM lot_costs WHERE lot_id=?").get(row.lotId)?.vat_basis_points??null;
   const economics=percent===null?null:priceAndMargin({priceCents:row.priceCents,costCents:cost,vatBasisPoints:vat,discountPercent:percent});
   if(economics){summary.suggestedGrossCents+=row.checkoutAvailable*economics.discountedPriceCents;summary.suggestedUnits+=row.checkoutAvailable;}
   risk.push({...row,days,units,costCents:cost,percent,economics});
  }
  risk.sort((a,b)=>a.days-b.days||b.units-a.units||a.lotId.localeCompare(b.lotId));
  const counts=can(actor,"stock.adjust",storeId)?countReviewQueue(db,{actorId,storeId}).map(c=>({...c,...stockDiscrepancy({recorded:c.recorded_qty,physical:c.physical_qty,costCents:knownUnitCost(db,c.lot_id)})})):[];
  const waste=wasteReport(db.prepare("SELECT -e.delta qty,w.reason,w.net_cost_cents costCents,e.created_at FROM waste_details w JOIN stock_events e ON e.id=w.event_id JOIN lots l ON l.id=e.lot_id WHERE l.store_id=? AND e.delta<0 AND e.created_at>=? AND e.created_at<?").all(storeId,new Date(Date.parse(asOf+"T00:00:00Z")-86400000).toISOString(),new Date(Date.parse(asOf+"T00:00:00Z")+172800000).toISOString()).filter(r=>businessDay(r.created_at,store.timezone)===asOf));
  const campaigns=db.prepare("SELECT status,COUNT(*) n FROM campaigns WHERE store_id=? AND status IN('pending','approved') GROUP BY status").all(storeId);
  return {asOf,ready:model.publicationReady,feed:model.feed,risk,summary,counts,waste,campaigns,tasks,pendingPosReviews:model.pendingPosReviews};
 });
}
