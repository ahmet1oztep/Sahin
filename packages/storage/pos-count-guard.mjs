// A physical count may already include an externally finalized sale or return.
// Conservative store-wide guard: do not reapply across a count cut-off without reconciliation.
import { PosReview } from "../domain/pos.mjs";
export function requireNoCountOverlap(db,{storeId,occurredAt,at}){
 const count=db.prepare("SELECT c.id FROM stock_counts c JOIN lots l ON l.id=c.lot_id JOIN count_decisions d ON d.count_id=c.id WHERE l.store_id=? AND d.decision IN('approved','matched') AND julianday(c.counted_at)>=julianday(?) AND julianday(c.counted_at)<=julianday(?) LIMIT 1").get(storeId,occurredAt,at);
 if(count)throw new PosReview("count_cutoff_review");
 const adjustment=db.prepare("SELECT e.id FROM stock_events e JOIN lots l ON l.id=e.lot_id WHERE l.store_id=? AND e.kind='ADJUSTMENT' AND julianday(e.created_at)>=julianday(?) AND julianday(e.created_at)<=julianday(?) LIMIT 1").get(storeId,occurredAt,at);
 if(adjustment)throw new PosReview("adjustment_cutoff_review");
}
