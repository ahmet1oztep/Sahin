export function locationQty(db,lotId,location){
 return db.prepare("SELECT qty FROM lot_locations WHERE lot_id=? AND location_code=?").get(lotId,location)?.qty??0;
}
export function unallocated(db,lot){
 return lot.qty-heldQty(db,lot.id)-db.prepare("SELECT COALESCE(SUM(qty),0) n FROM lot_locations WHERE lot_id=?").get(lot.id).n;
}
export function locationExists(db,storeId,code){
 return db.prepare("SELECT * FROM store_locations WHERE store_id=? AND code=?").get(storeId,code);
}
export function adjustLocation(db,lotId,code,delta){
 if(code===null)return;
 const current=locationQty(db,lotId,code);
 const next=current+delta;
 if(next<0)throw Error("INSUFFICIENT_LOCATION_STOCK");
 if(current===0){
  if(next>0)db.prepare("INSERT INTO lot_locations VALUES(?,?,?) ON CONFLICT(lot_id,location_code) DO UPDATE SET qty=excluded.qty").run(lotId,code,next);
 }else db.prepare("UPDATE lot_locations SET qty=? WHERE lot_id=? AND location_code=?").run(next,lotId,code);
}
export function heldQty(db,lotId){return db.prepare("SELECT qty FROM lot_held WHERE lot_id=?").get(lotId)?.qty??0;}
export function bumpLotVersion(db,lotId){db.prepare("UPDATE lots SET version=version+1 WHERE id=?").run(lotId);}
