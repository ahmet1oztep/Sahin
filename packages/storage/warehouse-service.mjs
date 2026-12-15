// Local movement and disposition service / Lagerbewegungen.
import { createHash } from "node:crypto";
import { transaction, actorFromDb, writeAudit, outbox, requireClock } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
import { positiveInteger } from "../core/quantity.mjs";
import { lotDateState } from "../core/lot-date.mjs";
import { businessDay } from "./db-helpers.mjs";

const actions=Object.freeze({move:"stock.move",dispose:"stock.dispose",supplier_return:"stock.supplier_return"});
const idOk=s=>typeof s==="string"&&/^[A-Za-z0-9._-]{1,64}$/.test(s);
const reasons=Object.freeze({move:["putaway","replenishment","relocation"],dispose:["damage","expiry","other"],supplier_return:["damage","quality","wrong_product","commercial"]});

function locationQty(db,lotId,location){
 return db.prepare("SELECT qty FROM lot_locations WHERE lot_id=? AND location_code=?").get(lotId,location)?.qty??0;
}
function unallocated(db,lot){
 return lot.qty-db.prepare("SELECT COALESCE(SUM(qty),0) n FROM lot_locations WHERE lot_id=?").get(lot.id).n;
}
function locationExists(db,storeId,code){
 return db.prepare("SELECT * FROM store_locations WHERE store_id=? AND code=?").get(storeId,code);
}
function adjustLocation(db,lotId,code,delta){
 if(code===null)return;
 const current=locationQty(db,lotId,code);
 const next=current+delta;
 if(next<0)throw Error("INSUFFICIENT_LOCATION_STOCK");
 if(current===0){
  if(next>0)db.prepare("INSERT INTO lot_locations VALUES(?,?,?) ON CONFLICT(lot_id,location_code) DO UPDATE SET qty=excluded.qty").run(lotId,code,next);
 }else db.prepare("UPDATE lot_locations SET qty=? WHERE lot_id=? AND location_code=?").run(next,lotId,code);
}
export function warehouseStock(db,{actorId,lotId}){
 const lot=db.prepare("SELECT * FROM lots WHERE id=?").get(lotId);
 if(!lot)throw Error("LOT_NOT_FOUND");
 requirePermission(actorFromDb(db,actorId),"stock.read",lot.store_id);
 return {lotId,quantity:lot.qty,version:lot.version,unallocated:unallocated(db,lot),locations:db.prepare("SELECT location_code,qty FROM lot_locations WHERE lot_id=? AND qty>0 ORDER BY location_code").all(lotId)};
}
export function warehouseOperation(db,request){
 return transaction(db,()=>{
  const {actorId,id,lotId,kind,quantity,reasonCode,at,expectedVersion}=request;
  const from=request.fromLocation??null,to=request.toLocation??null,receiptLineId=request.receiptLineId??null;
  requireClock(at);
  if(!Object.hasOwn(actions,kind)||!idOk(id)||!positiveInteger(quantity)||!reasons[kind].includes(reasonCode)||from!==null&&!idOk(from)||to!==null&&!idOk(to))throw Error("INVALID_OPERATION");
  const lot=db.prepare("SELECT l.*,s.timezone FROM lots l JOIN stores s ON s.id=l.store_id WHERE l.id=?").get(lotId);
  if(!lot)throw Error("LOT_NOT_FOUND");
  const actor=actorFromDb(db,actorId);requirePermission(actor,actions[kind],lot.store_id);
  const hash=createHash("sha256").update(JSON.stringify([lotId,kind,quantity,from,to,receiptLineId,reasonCode,expectedVersion])).digest("hex");
  const prior=db.prepare("SELECT * FROM warehouse_operations WHERE id=?").get(id);
  if(prior){
   if(prior.request_hash!==hash)throw Error("IDEMPOTENCY_CONFLICT");
   return {status:"posted",eventId:prior.stock_event_id,replayed:true};
  }
  if(!Number.isSafeInteger(expectedVersion)||lot.version!==expectedVersion)throw Error("STALE_VERSION");
  if(from!==null&&!locationExists(db,lot.store_id,from))throw Error("UNKNOWN_LOCATION");
  const source=from===null?unallocated(db,lot):locationQty(db,lotId,from);
  if(source<quantity)throw Error("INSUFFICIENT_LOCATION_STOCK");
  let eventId=null;
  if(kind==="move"){
   if(from===to||receiptLineId!==null)throw Error("INVALID_MOVE");
   if(to!==null){
    const dest=locationExists(db,lot.store_id,to);
    if(!dest||dest.active!==1)throw Error("UNKNOWN_LOCATION");
    if(dest.kind==="shelf"&&lotDateState({dateKind:lot.date_kind,expiryDate:lot.expiry_date},businessDay(at,lot.timezone)).state!=="available")throw Error("RESTRICTED_LOT");
   }
   adjustLocation(db,lotId,from,-quantity);
   adjustLocation(db,lotId,to,quantity);
  }else{
   if(to!==null||kind==="dispose"&&receiptLineId!==null)throw Error("INVALID_DISPOSITION");
   if(kind==="supplier_return"){
    const l=db.prepare("SELECT * FROM receipt_lines WHERE id=? AND lot_id=? AND status='accepted'").get(receiptLineId,lotId);
    const returned=db.prepare("SELECT COALESCE(SUM(qty),0) n FROM warehouse_operations WHERE receipt_line_id=? AND kind='supplier_return'").get(receiptLineId).n;
    if(!l||returned+quantity>l.received_qty)throw Error("RETURN_EXCEEDS_RECEIPT");
   }
   adjustLocation(db,lotId,from,-quantity);
   eventId="warehouse:"+id;
   db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta,created_at) VALUES(?,?,?,?,?)").run(eventId,lotId,kind==="dispose"?"DISPOSAL":"SUPPLIER_RETURN",-quantity,at);
   if(kind==="dispose"){
    const cost=db.prepare("SELECT net_cost_cents FROM lot_costs WHERE lot_id=?").get(lotId)?.net_cost_cents??null;
    db.prepare("INSERT INTO waste_details(event_id,reason,net_cost_cents) VALUES(?,?,?)").run(eventId,reasonCode,cost);
   }
  }
  db.prepare("INSERT INTO warehouse_operations(id,lot_id,kind,qty,from_location,to_location,receipt_line_id,stock_event_id,reason_code,actor_id,at_utc,request_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)").run(id,lotId,kind,quantity,from,to,receiptLineId,eventId,reasonCode,actor.id,at,hash);
  writeAudit(db,auditEvent({id:"audit:warehouse:"+id,actor,action:actions[kind],storeId:lot.store_id,targetId:lotId,at,before:{quantity:lot.qty},after:{quantity:kind==="move"?lot.qty:lot.qty-quantity,reasonCode},correlationId:id}));
  outbox(db,{id:"warehouse:"+id,storeId:lot.store_id,type:"warehouse."+kind,targetId:lotId,payload:{operationId:id,eventId,lotId,quantity,from,to,receiptLineId},at});
  return {status:"posted",eventId,replayed:false};
 });
}
