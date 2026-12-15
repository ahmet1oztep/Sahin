// Stateless warehouse preview: use existing pure domain engines, never persist example data.
import {decodeScan,matchScan} from "../../packages/domain/barcode.mjs";
import {planReceipt} from "../../packages/domain/receiving.mjs";
import {countPlan} from "../../packages/domain/warehouse.mjs";
import {buildWarehouseTasks} from "../../packages/domain/warehouse-tasks.mjs";
import {lots} from "./domain.mjs";
export const asOf="2026-12-15", storeId="demo";
const actor={id:"demo-warehouse",active:true,role:"warehouse",storeIds:[storeId]};
const exampleGtin=s=>{const prefix=s.slice(0,-1);let total=0;for(let i=prefix.length-1,w=3;i>=0;i--,w=4-w)total+=Number(prefix[i])*w;return prefix+(10-total%10)%10;};
export const demoLots=lots.map((l,i)=>({...l,barcode:exampleGtin(l.barcode),storeId,qty:l.stock,version:1,dateKind:l.type,expiryDate:new Date(Date.parse(asOf)+l.days*86400000).toISOString().slice(0,10),heldQty:0,unallocated:i===0?6:0,location:i===0?"R-01":"R-02"}));
export const catalog=[...new Map(demoLots.map(l=>[l.barcode,{gtin:l.barcode,tr:l.tr,de:l.de}])).values()];
export const tasks=()=>buildWarehouseTasks({lots:demoLots,asOf,receipts:[{id:"DEMO-01",pending:1}]});
export function warehousePreview(form){
 const action=form.get("action");
 try{
 if(action==="scan"){const scan=decodeScan(form.get("barcode"));return {action,scan,match:matchScan(scan,catalog)};}
 if(action==="count"){const lot=demoLots.find(l=>l.id===form.get("lot"));const raw=form.get("quantity");if(!lot||!/^\d+$/.test(raw??""))throw Error("INVALID_INPUT");return {action,...countPlan({actor,storeId,lot,physical:Number(raw),expectedVersion:lot.version})};}
 if(action==="receipt"){const raw=form.get("quantity");if(!/^\d+$/.test(raw??""))throw Error("INVALID_INPUT");const observed={barcode:form.get("barcode"),unit:"each",quantity:Number(raw),batchCode:form.get("batch"),expiryDate:form.get("date")||null,dateConfirmed:form.get("confirmed")==="yes"};const v=planReceipt({actor,storeId,deliveryId:"DEMO-01",lineId:"L1",expected:{productId:"milk",gtin:demoLots[0].barcode,expectedQty:24,dateKind:"MHD"},observed,asOf});return {action,status:v.status,quantity:v.quantity,findings:v.findings,physicalContentsVerified:v.physicalContentsVerified};}
 return {action,error:"INVALID_ACTION"};
 }catch(e){return {action,error:["INVALID_QUANTITY","INVALID_INPUT","INVALID_OR_STALE_COUNT"].includes(e.message)?e.message:"INVALID_INPUT"};}
}
