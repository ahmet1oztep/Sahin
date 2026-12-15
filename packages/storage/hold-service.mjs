// Quarantine commands are atomic, scoped and replay-safe.
import { createHash } from "node:crypto";
import { knownUnitCost } from "./receipt-costs.mjs";
import { transaction, actorFromDb, writeAudit, outbox, requireClock, businessDay } from "./db-helpers.mjs";
import { locationQty, unallocated, adjustLocation, heldQty, bumpLotVersion } from "./locations.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
import { positiveInteger } from "../core/quantity.mjs";
import { lotDateState } from "../core/lot-date.mjs";
const idOk=s=>typeof s==="string"&&/^[A-Za-z0-9._-]{1,64}$/.test(s);
export function holdOperation(db,r){
 return transaction(db,()=>{
  requireClock(r.at);
  const {id,actorId,lotId,quantity,kind,reasonCode,expectedVersion}=r;
  const from=r.fromLocation??null,holdId=r.holdId??null,receiptLineId=r.receiptLineId??null;
  if(!idOk(id)||!positiveInteger(quantity)||!["hold","release","dispose","supplier_return"].includes(kind))throw Error("INVALID_HOLD");
  const lot=db.prepare("SELECT l.*,s.timezone FROM lots l JOIN stores s ON s.id=l.store_id WHERE l.id=?").get(lotId);
  if(!lot)throw Error("LOT_NOT_FOUND");
  const actor=actorFromDb(db,actorId),action=kind==="hold"?"stock.hold":kind==="release"?"stock.release":kind==="supplier_return"?"stock.supplier_return":"stock.dispose";
  requirePermission(actor,action,lot.store_id);
  const hash=createHash("sha256").update(JSON.stringify([lotId,quantity,kind,reasonCode,expectedVersion,from,holdId,receiptLineId])).digest("hex");
  const prior=db.prepare("SELECT * FROM hold_commands WHERE id=?").get(id);
  if(prior){if(prior.request_hash!==hash)throw Error("IDEMPOTENCY_CONFLICT");return {...JSON.parse(prior.result_json),replayed:true};}
  if(lot.version!==expectedVersion)throw Error("STALE_VERSION");
  const before=heldQty(db,lotId);
  let eventId=null;
  if(kind!=="supplier_return"&&receiptLineId!==null)throw Error("INVALID_RETURN");
  if(kind==="hold"){
   if(holdId!==null||!["damage","quality","recall","date_check"].includes(reasonCode))throw Error("INVALID_REASON");
   if((from===null?unallocated(db,lot):locationQty(db,lotId,from))<quantity)throw Error("INSUFFICIENT_LOCATION_STOCK");
   adjustLocation(db,lotId,from,-quantity);
   db.prepare("INSERT INTO stock_holds VALUES(?,?,?,?,?,?)").run(id,lotId,quantity,reasonCode,actor.id,r.at);
   bumpLotVersion(db,lotId);
  }else{
   if(from!==null||!idOk(holdId)||!db.prepare("SELECT id FROM stock_holds WHERE id=? AND lot_id=?").get(holdId,lotId))throw Error("HOLD_NOT_FOUND");
   if(kind==="release"){
    if(reasonCode!=="verified_safe"||lotDateState({dateKind:lot.date_kind,expiryDate:lot.expiry_date},businessDay(r.at,lot.timezone)).state!=="available")throw Error("RESTRICTED_LOT");
   }else if(kind==="supplier_return"){
    if(!["damage","quality","wrong_product","commercial"].includes(reasonCode))throw Error("INVALID_REASON");
    const line=db.prepare("SELECT l.*,r.supplier_id FROM receipt_lines l JOIN receipts r ON r.id=l.receipt_id WHERE l.id=? AND l.lot_id=? AND l.status='accepted'").get(receiptLineId,lotId);
    const suppliers=db.prepare("SELECT DISTINCT r.supplier_id FROM receipt_lines l JOIN receipts r ON r.id=l.receipt_id WHERE l.lot_id=? AND l.status='accepted'").all(lotId);
    const returned=db.prepare("SELECT COALESCE(SUM(qty),0) n FROM warehouse_operations WHERE receipt_line_id=? AND kind='supplier_return'").get(receiptLineId).n;
    if(!line||returned+quantity>line.received_qty||suppliers.length!==1)throw Error("SUPPLIER_RETURN_REVIEW");
   }else if(!["damage","expiry","other"].includes(reasonCode))throw Error("INVALID_REASON");
   db.prepare("INSERT INTO stock_hold_releases VALUES(?,?,?,?,?,?)").run(id,holdId,quantity,actor.id,r.at,kind==="dispose"?"disposed":kind==="supplier_return"?"returned":reasonCode);
   if(kind==="dispose"||kind==="supplier_return"){
    eventId="hold:"+id;
    db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta,created_at) VALUES(?,?,?,?,?)").run(eventId,lotId,kind==="dispose"?"DISPOSAL":"SUPPLIER_RETURN",-quantity,r.at);
    if(kind==="dispose"){const cost=knownUnitCost(db,lotId);db.prepare("INSERT INTO waste_details VALUES(?,?,?)").run(eventId,reasonCode,cost);}
    else db.prepare("INSERT INTO warehouse_operations(id,lot_id,kind,qty,from_location,to_location,receipt_line_id,stock_event_id,reason_code,actor_id,at_utc,request_hash) VALUES(?,?,?,?,NULL,NULL,?,?,?,?,?,?)").run("hold:"+id,lotId,"supplier_return",quantity,receiptLineId,eventId,reasonCode,actor.id,r.at,hash);
   }else bumpLotVersion(db,lotId);
  }
  const after=heldQty(db,lotId);
  writeAudit(db,auditEvent({id:"audit:hold:"+id,actor,action,storeId:lot.store_id,targetId:lotId,at:r.at,before:{heldQty:before,quantity:lot.qty},after:{heldQty:after,quantity:eventId?lot.qty-quantity:lot.qty,reasonCode},correlationId:id}));
  outbox(db,{id:"hold:"+id,storeId:lot.store_id,type:"stock."+kind,targetId:lotId,payload:{id,lotId,quantity,heldQty:after,eventId},at:r.at});
  const result={status:"posted",heldQty:after,eventId};
  db.prepare("INSERT INTO hold_commands VALUES(?,?,?,?)").run(id,hash,lotId,JSON.stringify(result));
  return {...result,replayed:false};
 });
}
