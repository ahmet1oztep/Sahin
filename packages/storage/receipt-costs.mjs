// Conservative cost evidence: never invent costs for mixed or unknown receipts.
export function recordReceiptCost(db,{eventId,lotId,supplierId,netCostCents,vatBasisPoints}){
 db.prepare("INSERT INTO receipt_cost_evidence VALUES(?,?,?,?)").run(eventId,netCostCents??null,vatBasisPoints??null,supplierId);
 const rows=db.prepare("SELECT c.net_cost_cents cost,c.vat_basis_points vat FROM stock_events e LEFT JOIN receipt_cost_evidence c ON c.event_id=e.id WHERE e.lot_id=? AND e.delta>0").all(lotId);
 const first=rows[0];
 if(first?.cost!=null&&first?.vat!=null&&rows.every(r=>r.cost===first.cost&&r.vat===first.vat)){
  db.prepare("INSERT INTO lot_costs VALUES(?,?,?) ON CONFLICT(lot_id) DO UPDATE SET net_cost_cents=excluded.net_cost_cents,vat_basis_points=excluded.vat_basis_points").run(lotId,first.cost,first.vat);
 }else db.prepare("DELETE FROM lot_costs WHERE lot_id=?").run(lotId);
}
export function recordShortage(db,line,received,at){
 const qty=Math.max(0,(line.expected_qty??received)-received);
 if(qty>0)db.prepare("INSERT INTO receipt_shortages VALUES(?,?,?)").run(line.id,qty,at);
}

export function knownUnitCost(db,lotId){
 const rows=db.prepare("SELECT c.net_cost_cents cost,c.event_id evidence FROM stock_events e LEFT JOIN receipt_cost_evidence c ON c.event_id=e.id WHERE e.lot_id=? AND e.delta>0").all(lotId);
 if(rows.some(r=>r.evidence!=null)){
  const first=rows[0]?.cost;
  return first!=null&&rows.every(r=>r.cost===first)?first:null;
 }
 return db.prepare("SELECT net_cost_cents FROM lot_costs WHERE lot_id=?").get(lotId)?.net_cost_cents??null;
}
