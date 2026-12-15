// One consistent SQLite read snapshot, scoped to the manager's store.
import { createHash } from "node:crypto";
import { readSnapshot,actorFromDb,requireClock,businessDay } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { buildStockSnapshot,stockSnapshotCsv } from "../integration/stock-snapshot.mjs";
export function exportStockSnapshot(db,{actorId,storeId,at}){
 return readSnapshot(db,()=>{
  requireClock(at);requirePermission(actorFromDb(db,actorId),"analytics.read",storeId);
  const store=db.prepare("SELECT timezone FROM stores WHERE id=?").get(storeId);
  if(!store)throw Error("STORE_NOT_FOUND");
  const asOf=businessDay(at,store.timezone);
  const products=db.prepare("SELECT p.*,COALESCE((SELECT price_cents FROM product_prices pp WHERE pp.store_id=? AND pp.product_id=p.id AND pp.effective_date<=? ORDER BY pp.effective_date DESC LIMIT 1),p.price_cents) current_price FROM products p WHERE EXISTS(SELECT 1 FROM lots l WHERE l.store_id=? AND l.product_id=p.id)").all(storeId,asOf,storeId).map(p=>({id:p.id,gtin:p.gtin,internalCode:p.internal_code,nameDe:p.name_de,nameTr:p.name_tr,priceCents:p.current_price}));
  const lots=db.prepare("SELECT * FROM stock_lot_snapshot WHERE store_id=?").all(storeId).map(l=>({id:l.id,storeId:l.store_id,productId:l.product_id,batchCode:l.lot_code,dateKind:l.date_kind,expiryDate:l.expiry_date,qty:l.qty,heldQty:l.held_qty,version:l.version}));
  const pendingPosReviews=db.prepare("SELECT COUNT(*) n FROM pos_events e JOIN pos_current_results r ON r.event_id=e.id WHERE e.store_id=? AND r.status='review'").get(storeId).n;
  const snapshot=buildStockSnapshot({storeId,asOf,capturedAt:at,products,lots,pendingPosReviews});
  const json=JSON.stringify(snapshot);
  return {snapshot,json,sha256:createHash("sha256").update(json).digest("hex"),csv:stockSnapshotCsv(snapshot)};
 });
}
