import { readStockModel } from "../../packages/storage/stock-read-model.mjs";
import { expiryDiscountSuggestion } from "../../packages/core/expiry-discount.mjs";
import { requireDay } from "../../packages/core/calendar.mjs";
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
   if(path==="/preview-ui.js"&&req.method==="GET"){res.writeHead(200,{"Content-Type":"application/javascript; charset=utf-8","X-Content-Type-Options":"nosniff","Cache-Control":"no-store"});return res.end('(()=>{const el=document.querySelector("[data-preview-clock]");if(!el)return;const locale=document.documentElement.lang==="de"?"de-DE":"tr-TR";const h=new Intl.DateTimeFormat(locale,{hour:"2-digit",minute:"2-digit",hourCycle:"h23"}),d=new Intl.DateTimeFormat(locale,{day:"2-digit",month:"2-digit",year:"numeric"});function tick(){const now=new Date();el.dateTime=now.toISOString();el.querySelector("b").textContent=h.format(now);el.querySelector("small").textContent=d.format(now);}tick();setInterval(tick,1000);})();');}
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
 if(!config.transfer?.endpoint)return ()=>{};
 const c=config.transfer,key=c.keyFile?readFileSync(c.keyFile,"utf8").trim():process.env[c.keyEnv??"SAHIN_STOCK_KEY"];
 if(!key||Buffer.byteLength(key)<32)throw Error("SIGNING_KEY_REQUIRED");
 const send=createStockHttpSender(c.endpoint);let busy=false,stopped=false;
 const tick=async()=>{
  if(busy||stopped)return;
  busy=true;
  try{
   const r={actorId:c.actorId,storeId:config.storeId,at:new Date().toISOString()};
   queueStockTransfer(db,r,{revisionFloor:config.exportRevisionFloor??0});
   if(config.spreadsheetDir){try{captureDailyWorkbook(db,r.storeId,config.spreadsheetDir);}catch{console.error("LOCAL_WORKBOOK_ARCHIVE_FAILED");}}
   // The latest live snapshot must not wait for a historical spreadsheet.
   await deliverLatestStock(db,r,{key,send});
   if(config.spreadsheetDir&&!stopped){try{await deliverDailyWorkbook(db,{storeId:r.storeId,endpoint:c.endpoint,key,dir:config.spreadsheetDir});}catch{console.error("DAILY_WORKBOOK_TRANSFER_FAILED");}}
  }catch(error){console.error("STOCK_TRANSFER_FAILED",error.code??error.message?.match(/^[A-Z0-9_]+$/)?.[0]??"INTERNAL");}
  finally{busy=false;}
 };
 const timer=setInterval(tick,60000);void tick();return ()=>{stopped=true;clearInterval(timer);};
}

export function prepareDueCampaigns(db,config,at){
 // Prepare only new candidates. Never invent a POS checkpoint, approve a loss or confirm a shelf price.
 const storeId=config.storeId,actorId=config.campaignActorId??config.transfer?.actorId??config.credentials?.find(c=>c.kind==="staff"&&can(actorFromDb(db,c.actorId),"campaign.propose",storeId))?.actorId;
 if(!actorId)return {prepared:0,skipped:0};
 const actor=actorFromDb(db,actorId);if(!can(actor,"campaign.propose",storeId))return {prepared:0,skipped:0};
 const store=db.prepare("SELECT timezone FROM stores WHERE id=?").get(storeId);
 if(!store)return {prepared:0,skipped:0};
 const asOf=businessDay(at,store.timezone),model=readStockModel(db,{storeId,asOf,at});
 if(!model.publicationReady)return {prepared:0,skipped:0};
 // A manual cancellation stays respected for this business day. An active proposal is
 // re-evaluated by the existing service, including yesterday's published price evidence.
 const cancelledToday=new Set(db.prepare("SELECT lot_id FROM campaigns WHERE store_id=? AND status='cancelled' AND proposed_on=?").all(storeId,asOf).map(c=>c.lot_id));
 const active=new Map(db.prepare("SELECT * FROM campaigns WHERE store_id=? AND status IN('pending','approved','published')").all(storeId).map(c=>[c.lot_id,c]));
 let prepared=0,skipped=0;
 for(const r of model.rows){
  if(!r.offerEligible||(!active.has(r.lotId)&&cancelledToday.has(r.lotId))||expiryDiscountSuggestion(requireDay(r.expiryDate)-requireDay(asOf),r.checkoutAvailable)===null)continue;
  if(prepared+skipped>=100)break;
  try{const previous=active.get(r.lotId);const proposal=prepareExpiryCampaign(db,{actorId,storeId,lotId:r.lotId,at});if(proposal.id!==previous?.id)prepared++;}
  catch(e){if(!["LOT_INELIGIBLE","STOCK_NOT_READY","NO_EFFECTIVE_DISCOUNT","NO_EXPIRY_DISCOUNT"].includes(e.message))throw e;skipped++;}
 }
 return {prepared,skipped};
}
export function startCampaignLoop(db,config){
 const tick=()=>{try{prepareDueCampaigns(db,config,new Date().toISOString());}catch{console.error("CAMPAIGN_PREPARATION_FAILED");}};
 tick();const timer=setInterval(tick,60000);timer.unref();return ()=>clearInterval(timer);
}
