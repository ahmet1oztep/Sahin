import { stockWorkbook } from "../../packages/integration/stock-xlsx.mjs";
import { archiveWorkbook,sendWorkbook } from "./stock-workbook.mjs";
import { readFileSync } from "node:fs";
import { localApp } from "./local-app.mjs";
// Authenticated role-specific API. No browser-supplied actor, store or trusted clock.
import { equalSecret,body,reply,serverFor,handleError } from "./http.mjs";
import { actorFromDb } from "../../packages/storage/db-helpers.mjs";
import { requirePermission } from "../../packages/domain/permissions.mjs";
import { exportStockSnapshot } from "../../packages/storage/stock-export-service.mjs";
import { previewReceiptImport,importReceiptCsv } from "../../packages/storage/receipt-import-service.mjs";
import { receiptSummary,closeReceipt } from "../../packages/storage/receipt-drafts.mjs";
import { postReceiptLine,approveReceiptLine } from "../../packages/storage/receipt-service.mjs";
import { warehouseOperation,warehouseStock } from "../../packages/storage/warehouse-service.mjs";
import { holdOperation } from "../../packages/storage/hold-service.mjs";
import { importPosDocument } from "../../packages/storage/pos-adapter-service.mjs";
import { recordPosCheckpoint,verifyBatch } from "../../packages/storage/pos-integrity.mjs";
import { prepareExpiryCampaign,approveExpiryCampaign,confirmExpiryPrice,cancelExpiryCampaign } from "../../packages/storage/expiry-campaign-service.mjs";
import { queueStockTransfer,deliverLatestStock } from "../../packages/storage/stock-transfer-service.mjs";
import { createStockHttpSender } from "../../packages/integration/stock-http.mjs";
const actions={
 "stock.export":["analytics.read",exportStockSnapshot],
 "receipt.preview":["stock.receive",previewReceiptImport],"receipt.import":["stock.receive",importReceiptCsv],
 "receipt.summary":["stock.read",receiptSummary],"receipt.post":["stock.receive",postReceiptLine],"receipt.approve":["receipt.approve",approveReceiptLine],"receipt.close":["receipt.close",closeReceipt],
 "warehouse.stock":["stock.read",warehouseStock],"warehouse.operation":["stock.move",warehouseOperation],"warehouse.hold":["stock.hold",holdOperation],
 "batch.verify":["stock.adjust",verifyBatch],"campaign.prepare":["campaign.propose",prepareExpiryCampaign],"campaign.approve":["campaign.approve",approveExpiryCampaign],"campaign.confirm":["campaign.publish",confirmExpiryPrice],"campaign.cancel":["campaign.cancel",cancelExpiryCampaign]
};
export function localServer(db,config){
 const server=serverFor(config,async(req,res)=>{
  try{
   const u=new URL(req.url,"http://localhost"),path=u.pathname;
   if(path==="/app")return await localApp(req,res,db,config,u);
   if(req.method==="GET"&&path==="/health")return reply(res,200,{service:"sahin-local",apiVersion:1});
   const authorization=req.headers.authorization;
   const token=typeof authorization==="string"&&authorization.startsWith("Bearer ")?authorization.slice(7):null;
   const credential=(config.credentials??[]).find(c=>equalSecret(token,c.token));
   if(!credential)return reply(res,401,{error:"UNAUTHORIZED"});
   if(req.method!=="POST"||path!=="/api/v1/action")return reply(res,404,{error:"NOT_FOUND"});
   const input=JSON.parse(await body(req,1024*1024));
   const actor=actorFromDb(db,credential.actorId),storeId=config.storeId,at=new Date().toISOString();
   if(!actor.active)throw Error("FORBIDDEN");
   if(input.action==="pos.document"||input.action==="pos.checkpoint"){
    if(credential.kind!=="pos")throw Error("FORBIDDEN");
    requirePermission(actor,"sale.record",storeId);
    const ctx={actorId:actor.id,storeId,sourceId:credential.sourceId,at};
    return reply(res,200,input.action==="pos.document"?importPosDocument(db,input.data,ctx):recordPosCheckpoint(db,{...input.data,...ctx}));
   }
   if(credential.kind!=="staff"||!Object.hasOwn(actions,input.action))throw Error("FORBIDDEN");
   const [permission,run]=actions[input.action];requirePermission(actor,permission,storeId);
   const data=input.data??{};
   // IDs that infer store must be bound to this configured store before the service call.
   for(const [key,table] of [["lotId","lots"],["receiptId","receipts"],["campaignId","campaigns"]]){
    if(data[key]!=null&&!db.prepare("SELECT id FROM "+table+" WHERE id=? AND store_id=?").get(data[key],storeId))throw Error("FORBIDDEN");
   }
   return reply(res,200,run(db,{...data,actorId:actor.id,storeId,at}));
  }catch(e){handleError(res,e);}
 });
 return server;
}
export function startTransferLoop(db,config){
 if(!config.transfer?.endpoint)return ()=>{};
 const c=config.transfer,key=c.keyFile?readFileSync(c.keyFile,"utf8").trim():process.env[c.keyEnv??"SAHIN_STOCK_KEY"];
 if(!key||Buffer.byteLength(key)<32)throw Error("SIGNING_KEY_REQUIRED");
 const sendJson=createStockHttpSender(c.endpoint);let busy=false,lastHour="";
 const send=async payload=>{
  const ack=await sendJson(payload),s=JSON.parse(payload.json),hour=s.businessDate+"/"+s.capturedAt.slice(0,13);
  if(config.spreadsheetDir&&hour!==lastHour){
   const bytes=stockWorkbook(s);archiveWorkbook(config.spreadsheetDir,s,bytes);
   await sendWorkbook(c.endpoint,{storeId:s.storeId,revision:s.revision,bytes,key});lastHour=hour;
  }
  return ack;
 };
 const tick=async()=>{if(busy)return;busy=true;try{
  const r={actorId:c.actorId,storeId:config.storeId,at:new Date().toISOString()};
  queueStockTransfer(db,r);await deliverLatestStock(db,r,{key,send});
 }catch{console.error("Stock transfer tick failed; inspect local configuration and delivery journal.");}finally{busy=false;}};
 const timer=setInterval(tick,60000);void tick();return ()=>clearInterval(timer);
}
