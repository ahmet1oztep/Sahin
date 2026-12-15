// Shared local stock projection for export and campaign decisions.
import { feedReadiness } from "./pos-integrity.mjs";
import { buildStockSnapshot } from "../integration/stock-snapshot.mjs";
export function readStockModel(db,{storeId,asOf,at}){
  const products=db.prepare("SELECT p.*,COALESCE((SELECT price_cents FROM product_prices pp WHERE pp.store_id=? AND pp.product_id=p.id AND pp.effective_date<=? ORDER BY pp.effective_date DESC LIMIT 1),p.price_cents) current_price FROM products p WHERE EXISTS(SELECT 1 FROM lots l WHERE l.store_id=? AND l.product_id=p.id)").all(storeId,asOf,storeId).map(p=>({id:p.id,gtin:p.gtin,internalCode:p.internal_code,nameDe:p.name_de,nameTr:p.name_tr,priceCents:p.current_price}));
  const mode=db.prepare("SELECT allocation_mode FROM pos_sources WHERE store_id=? AND active=1").get(storeId)?.allocation_mode;
  const lots=db.prepare("SELECT l.*,COALESCE(u.revision,0) uncertainty FROM stock_lot_snapshot l LEFT JOIN batch_uncertainty u ON u.store_id=l.store_id AND u.product_id=l.product_id WHERE l.store_id=?").all(storeId).map(l=>{
   const loc=db.prepare("SELECT COALESCE(SUM(a.qty),0) allocated,COALESCE(SUM(CASE WHEN s.kind='shelf' AND s.active=1 THEN a.qty ELSE 0 END),0) shelf FROM lot_locations a LEFT JOIN store_locations s ON s.store_id=? AND s.code=a.location_code WHERE a.lot_id=?").get(storeId,l.id);
   const verified=l.uncertainty===0||!!db.prepare("SELECT id FROM batch_verifications WHERE lot_id=? AND lot_version=? AND uncertainty_revision=? LIMIT 1").get(l.id,l.version,l.uncertainty);
   return {id:l.id,storeId:l.store_id,productId:l.product_id,batchCode:l.lot_code,dateKind:l.date_kind,expiryDate:l.expiry_date,qty:l.qty,heldQty:l.held_qty,version:l.version,batchVerified:verified,shelfQty:loc.shelf,checkoutQty:loc.shelf+(mode==="shelf_and_unallocated"?l.qty-l.held_qty-loc.allocated:0)};
  });
  const pendingPosReviews=db.prepare("SELECT COUNT(*) n FROM pos_events e JOIN pos_current_results r ON r.event_id=e.id WHERE e.store_id=? AND r.status='review'").get(storeId).n;
  const feed=feedReadiness(db,storeId,at);
  const snapshot=buildStockSnapshot({storeId,asOf,capturedAt:at,products,lots,pendingPosReviews,feed});
  return snapshot;
}
