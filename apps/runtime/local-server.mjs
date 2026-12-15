import { serveBrand } from "./ui/brand.mjs";
import { staffUiScript } from "./ui/personalization.mjs";
import { captureDailyWorkbook,deliverDailyWorkbook } from "./daily-workbook.mjs";
import { readFileSync } from "node:fs";
import { localApp } from "./local-app.mjs";
// Authenticated role-specific API. No browser-supplied actor, store or trusted clock.
import { equalSecret,body,reply,serverFor,handleError } from "./http.mjs";
import { actorFromDb,businessDay } from "../../packages/storage/db-helpers.mjs";
import { requirePermission,can } from "../../packages/domain/permissions.mjs";
import { exportStockSnapshot } from "../../packages/storage/stock-export-service.mjs";
import { previewReceiptImport,importReceiptCsv } from "../../packages/storage/receipt-import-service.mjs";
import { receiptSummary,closeReceipt } from "../../packages/storage/receipt-drafts.mjs";
import { postReceiptLine,approveReceiptLine } from "../../packages/storage/receipt-service.mjs";
import { warehouseOperation,warehouseStock } from "../../packages/storage/warehouse-service.mjs";
import { holdOperation } from "../../packages/storage/hold-service.mjs";
import { importPosDocument } from "../../packages/storage/pos-adapter-service.mjs";
import { recordPosCheckpoint,verifyBatch } from "../../packages/storage/pos-integrity.mjs";
import { prepareDueExpiryCampaigns,prepareExpiryCampaign,approveExpiryCampaign,confirmExpiryPrice,cancelExpiryCampaign } from "../../packages/storage/expiry-campaign-service.mjs";
import { queueStockTransfer,deliverLatestStock } from "../../packages/storage/stock-transfer-service.mjs";
import { createStockHttpSender } from "../../packages/integration/stock-http.mjs";
const actions={
 "stock.export":["analytics.read",exportStockSnapshot],
 "receipt.preview":["stock.receive",previewReceiptImport],"receipt.import":["stock.receive",importReceiptCsv],
 "receipt.summary":["stock.read",receiptSummary],"receipt.post":["stock.receive",postReceiptLine],"receipt.approve":["receipt.approve",approveReceiptLine],"receipt.close":["receipt.close",closeReceipt],
 "warehouse.stock":["stock.read",warehouseStock],"warehouse.operation":["stock.move",warehouseOperation],"warehouse.hold":["stock.hold",holdOperation],
 "batch.verify":["stock.adjust",verifyBatch],"campaign.prepare":["campaign.propose",prepareExpiryCampaign],"campaign.approve":["campaign.approve",approveExpiryCampaign],"campaign.confirm":["campaign.publish",confirmExpiryPrice],"campaign.cancel":["campaign.cancel",cancelExpiryCampaign]
};
export function localServer(db,config,dir){
 const server=serverFor(config,async(req,res)=>{
  try{
   const u=new URL(req.url,"http://localhost"),path=u.pathname;
   if(path==="/app")return await localApp(req,res,db,config,u,dir);
   if(serveBrand(req,res,path))return;
   if(path==="/preview-ui.js"&&req.method==="GET"){
    res.writeHead(200,{"Content-Type":"application/javascript; charset=utf-8","X-Content-Type-Options":"nosniff","Cache-Control":"no-store"});
    return res.end(staffUiScript);
   }
   if(req.method==="GET"&&path==="/health")return reply(res,200,{service:"sahin-local",apiVersion:1});
   const authorization=req.headers.authorization;
   const token=typeof authorization==="string"&&authorization.startsWith("Bearer ")?authorization.slice(7):null;
   const credential=(config.credentials??[]).find(c=>equalSecret(token,c.token));
   if(!credential||credential.kind==="staff"&&credential.password)return reply(res,401,{error:"UNAUTHORIZED"});
   if(req.method!=="POST"||path!=="/api/v1/action")return reply(res,404,{error:"NOT_FOUND"});
   const input=JSON.parse(await body(req,1024*1024));
   const actor=actorFromDb(db,credential.actorId),storeId=config.storeId,at=new Date().toISOString();
   if(!actor.active)throw Error("FORBIDDEN");
   if(input.action==="pos.document"||input.action==="pos.checkpoint"){
    if(credential.kind!=="pos"||config.register===true)throw Error("FORBIDDEN");
    requirePermission(actor,"sale.record",storeId);
    const ctx={actorId:actor.id,storeId,sourceId:credential.sourceId,at};
    return reply(res,200,input.action==="pos.document"?importPosDocument(db,input.data,ctx):recordPosCheckpoint(db,{...input.data,...ctx}));
   }
   if(credential.kind!=="staff"||!Object.hasOwn(actions,input.action)||config.recoveryPending&&input.action==="stock.export")throw Error("FORBIDDEN");
   const [permission,run]=actions[input.action];requirePermission(actor,permission,storeId);
   const data=input.data??{};
   // IDs that infer store must be bound to this configured store before the service call.
   for(const [key,table] of [["lotId","lots"],["receiptId","receipts"],["campaignId","campaigns"]]){
    if(data[key]!=null&&!db.prepare("SELECT id FROM "+table+" WHERE id=? AND store_id=?").get(data[key],storeId))throw Error("FORBIDDEN");
   }
   const context={...data,actorId:actor.id,storeId,at};
    return reply(res,200,input.action==="stock.export"?exportStockSnapshot(db,context,{revisionFloor:config.exportRevisionFloor??0}):run(db,context));
  }catch(e){handleError(res,e);}
 });
 return server;
}
export function startTransferLoop(db,config){
 let busy=false,stopped=false;
 const tick=async()=>{
  const c=config.transfer;
  if(busy||stopped||!c?.endpoint)return;
  busy=true;
  try{
   const key=c.keyFile?readFileSync(c.keyFile,"utf8").trim():process.env[c.keyEnv??"SAHIN_STOCK_KEY"];
   if(!key||Buffer.byteLength(key)<32)throw Error("SIGNING_KEY_REQUIRED");
   const send=createStockHttpSender(c.endpoint);
   const r={actorId:c.actorId,storeId:config.storeId,at:new Date().toISOString()};
   queueStockTransfer(db,r,{revisionFloor:config.exportRevisionFloor??0});
   if(config.spreadsheetDir){try{captureDailyWorkbook(db,r.storeId,config.spreadsheetDir);}catch{console.error("LOCAL_WORKBOOK_ARCHIVE_FAILED");}}
   // The latest live snapshot must not wait for a historical spreadsheet.
   await deliverLatestStock(db,r,{key,send});
   if(config.spreadsheetDir&&!stopped&&config.transfer===c){try{await deliverDailyWorkbook(db,{storeId:r.storeId,endpoint:c.endpoint,key,dir:config.spreadsheetDir});}catch{console.error("DAILY_WORKBOOK_TRANSFER_FAILED");}}
  }catch(error){console.error("STOCK_TRANSFER_FAILED",error.code??error.message?.match(/^[A-Z0-9_]+$/)?.[0]??"INTERNAL");}
  finally{busy=false;}
 };
 const timer=setInterval(tick,60000);void tick();return ()=>{stopped=true;clearInterval(timer);};
}

export function prepareDueCampaigns(db,config,at,afterLot=null){
 // Prepare only new candidates. Never invent a POS checkpoint, approve a loss or confirm a shelf price.
 const storeId=config.storeId,actorId=config.campaignActorId??config.transfer?.actorId??config.credentials?.find(c=>c.kind==="staff"&&can(actorFromDb(db,c.actorId),"campaign.propose",storeId))?.actorId;
 if(!actorId)return {prepared:0,skipped:0};
 const actor=actorFromDb(db,actorId);if(!can(actor,"campaign.propose",storeId))return {prepared:0,skipped:0};
 return prepareDueExpiryCampaigns(db,{actorId,storeId,at},{afterLot});
}
export function startCampaignLoop(db,config){
 let cursor=null;
 const tick=()=>{try{cursor=prepareDueCampaigns(db,config,new Date().toISOString(),cursor).nextCursor??null;}catch{console.error("CAMPAIGN_PREPARATION_FAILED");}};
 tick();const timer=setInterval(tick,60000);timer.unref();return ()=>clearInterval(timer);
}
