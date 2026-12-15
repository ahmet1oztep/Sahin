import {requirePermission} from "../../packages/domain/permissions.mjs";
import {gtinKey} from "../../packages/domain/barcode.mjs";
import {ingestPosEvent} from "../../packages/storage/pos-service.mjs";

function authorize(ctx,permission="sale.record"){
 if(!ctx.registerEnabled||ctx.recoveryPending)throw Error("FORBIDDEN");
 requirePermission(ctx.actor,permission,ctx.storeId);
}
const integer=(n,min,max)=>Number.isSafeInteger(n)&&n>=min&&n<=max;
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export function registerLookup(db,ctx,input){
 authorize(ctx);
 const q=input.trim().slice(0,100);
 if(!q)return [];
 const exact=db.prepare("SELECT id,name_de,name_tr,price_cents FROM products WHERE gtin=? OR internal_code=?").all(gtinKey(q)??"",q);
 if(exact.length)return exact.map(row=>({...row,exact:true}));
 const pattern="%"+q.replace(/[!%_]/g,"!$&")+"%";
 return db.prepare("SELECT id,name_de,name_tr,price_cents FROM products WHERE name_de LIKE ? ESCAPE '!' OR name_tr LIKE ? ESCAPE '!' ORDER BY name_de LIMIT 20").all(pattern,pattern);
}
function post(db,ctx,id,kind,lines,payment){
 if(!uuid.test(id??""))throw Error("INVALID_INPUT");
 const source=db.prepare("SELECT source_id FROM pos_sources WHERE store_id=? AND active=1").get(ctx.storeId);
 if(!source)throw Error("POS_SOURCE_NOT_AUTHORIZED");
 const externalId="register:"+id;
 const existing=db.prepare("SELECT actor_id,occurred_at FROM pos_events WHERE store_id=? AND source_id=? AND external_id=?").get(ctx.storeId,source.source_id,externalId);
 if(existing&&existing.actor_id!==ctx.actor.id)throw Error("FORBIDDEN");
 const outcome=ingestPosEvent(db,{actorId:ctx.actor.id,storeId:ctx.storeId,sourceId:source.source_id,externalId,kind,occurredAt:existing?.occurred_at??ctx.at,at:ctx.at,lines},{registerPayment:payment,requirePosted:true});
 return {status:kind==="sale"?"sale_saved":"return_saved",id:outcome.eventId};
}
export function finishRegisterSale(db,ctx,form){
 authorize(ctx);
 let cart;
 try{cart=JSON.parse(form.get("cart"));}catch{throw Error("INVALID_INPUT");}
 if(!Array.isArray(cart)||cart.length===0||cart.length>100||new Set(cart.map(row=>row?.id)).size!==cart.length)throw Error("INVALID_INPUT");
 const method=form.get("payment"),tendered=Number(form.get("tendered"));
 const product=db.prepare("SELECT gtin,internal_code,price_cents FROM products WHERE id=?");
 let total=0;
 const lines=cart.map((row,i)=>{
  if(typeof row?.id!=="string"||!integer(row.quantity,1,999))throw Error("INVALID_INPUT");
  const current=product.get(row.id);
  if(!current||!integer(current.price_cents,0,100_000_000)||current.price_cents!==row.price)throw Error("REGISTER_PRICE_CHANGED");
  if(row.batch!=null&&(typeof row.batch!=="string"||row.batch.length>80))throw Error("INVALID_INPUT");
  const grossLineCents=current.price_cents*row.quantity;
  total+=grossLineCents;
  return {lineRef:String(i+1),quantity:row.quantity,barcode:current.gtin??current.internal_code,codeKind:current.gtin?"gtin":"internal",batchCode:row.batch?.trim()||null,grossLineCents};
 });
 if(total>100_000_000||!["cash","card"].includes(method)||method==="cash"&&!integer(tendered,total,100_000_000)||method==="card"&&form.get("cardConfirmed")!=="yes")throw Error("REGISTER_PAYMENT_INVALID");
 return post(db,ctx,form.get("requestId"),"sale",lines,{method,total,tendered:method==="cash"?tendered:total,change:method==="cash"?tendered-total:0});
}
export function returnRegisterLine(db,ctx,form){
 authorize(ctx,"sale.reconcile");
 const quantity=Number(form.get("quantity")),allocationId=form.get("allocationId"),batchCode=form.get("batchCode")?.trim();
 const original=db.prepare("SELECT a.qty,a.line_ref,e.payload_json FROM pos_allocations a JOIN pos_events e ON e.id=a.event_id WHERE a.id=? AND e.store_id=? AND e.external_id LIKE 'register:%'").get(allocationId,ctx.storeId);
 if(!integer(quantity,1,999)||!batchCode||!original||quantity>original.qty)throw Error("REGISTER_RETURN_INVALID");
 const payload=JSON.parse(original.payload_json);
 const line=payload.lines.find(l=>l.lineRef===original.line_ref);
 const unit=line?.grossLineCents/line?.quantity;
 if(!integer(unit,0,100_000_000))throw Error("REGISTER_RETURN_INVALID");
 return post(db,ctx,form.get("requestId"),"return",[{lineRef:"1",quantity,allocationId,batchCode,grossLineCents:unit*quantity}],{method:payload.registerPayment.method,total:unit*quantity});
}
