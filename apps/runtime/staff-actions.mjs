// Trusted POST adapter. Actor, store and clock come from the authenticated request, never form data.
import { retryPosReview } from "../../packages/storage/pos-review-service.mjs";
import { requirePermission } from "../../packages/domain/permissions.mjs";
import { verifyBatch } from "../../packages/storage/pos-integrity.mjs";
import { recordCount,decideCount } from "../../packages/storage/count-service.mjs";
import { warehouseOperation } from "../../packages/storage/warehouse-service.mjs";
import { holdOperation } from "../../packages/storage/hold-service.mjs";
import { prepareExpiryCampaign,approveExpiryCampaign,confirmExpiryPrice,cancelExpiryCampaign } from "../../packages/storage/expiry-campaign-service.mjs";
import { previewReceiptImport,importReceiptCsv } from "../../packages/storage/receipt-import-service.mjs";
import { postReceiptLine,approveReceiptLine } from "../../packages/storage/receipt-service.mjs";
import { closeReceipt,rejectReceiptLine } from "../../packages/storage/receipt-drafts.mjs";
import { latestObservation } from "../../packages/storage/receipt-observations.mjs";
import { catalogColumns,previewCatalogImport,applyCatalogImport } from "./catalog-import.mjs";
import { addMasterData,columns } from "./setup.mjs";
function number(f,k){const x=f.get(k);if(!/^\d+$/.test(x??"")||!Number.isSafeInteger(Number(x)))throw Error("INVALID_INPUT");return Number(x);}
export function runAction(db,ctx,f){
 const {actor,storeId,at}=ctx,action=f.get("action"),data={actorId:actor.id,storeId,at};
 const lotId=f.get("lotId");
 const lot=()=>{if(!db.prepare("SELECT id FROM lots WHERE id=? AND store_id=?").get(lotId,storeId))throw Error("FORBIDDEN");return {...data,lotId};};
 const movement=()=>({...lot(),id:f.get("id"),expectedVersion:number(f,"expectedVersion"),quantity:number(f,"quantity"),fromLocation:f.get("fromLocation")||null,reasonCode:f.get("reasonCode")});
 switch(action){
 case "pos.retry":{requirePermission(actor,"sale.reconcile",storeId);if(f.get("confirmed")!=="yes")throw Error("CONFIRMATION_REQUIRED");const eventId=f.get("eventId");if(!db.prepare("SELECT id FROM pos_events WHERE id=? AND store_id=?").get(eventId,storeId))throw Error("FORBIDDEN");return retryPosReview(db,{...data,id:f.get("id"),eventId,expectedRevision:number(f,"expectedRevision")});}
 case "hold.release":case "hold.dispose":case "hold.return":{const kind=action==="hold.release"?"release":action==="hold.dispose"?"dispose":"supplier_return";requirePermission(actor,kind==="release"?"stock.release":kind==="dispose"?"stock.dispose":"stock.supplier_return",storeId);if(f.get("confirmed")!=="yes")throw Error("CONFIRMATION_REQUIRED");return holdOperation(db,{...lot(),id:f.get("id"),expectedVersion:number(f,"expectedVersion"),quantity:number(f,"quantity"),holdId:f.get("holdId"),kind,reasonCode:kind==="release"?"verified_safe":f.get("reasonCode"),receiptLineId:kind==="supplier_return"?f.get("receiptLineId"):null});}
 case "batch.verify":requirePermission(actor,"stock.adjust",storeId);return verifyBatch(db,{...lot(),id:f.get("id"),expectedVersion:number(f,"expectedVersion"),physical:number(f,"physical"),batchCode:f.get("batchCode"),expiryDate:f.get("expiryDate")||null});
 case "catalog.preview":case "catalog.apply":{
  if(ctx.recoveryPending)throw Error("FORBIDDEN");
  const raw=f.get("catalog")??"",mapping=Object.fromEntries(Object.keys(catalogColumns).filter(k=>f.has(k)).map(k=>[k,f.get(k)]));
  if(action==="catalog.preview")return {status:"catalog_preview",catalogPreview:previewCatalogImport(db,ctx,raw,mapping),catalogInput:raw};
  if(f.get("confirmed")!=="yes")throw Error("CONFIRMATION_REQUIRED");
  return applyCatalogImport(db,ctx,raw,mapping,f.get("token"));
 }
 case "master.add":{const kind=f.get("kind");if(!["products","suppliers","locations"].includes(kind))throw Error("INVALID_MASTER_KIND");const row=Object.fromEntries(columns[kind].map(k=>[k,f.get(k==="kind"?"kindLocation":k)??""]));return addMasterData(db,{...data,kind,row});}
 case "campaign.prepare":requirePermission(actor,"campaign.propose",storeId);return prepareExpiryCampaign(db,lot());
 case "campaign.approve":requirePermission(actor,"campaign.approve",storeId);return approveExpiryCampaign(db,{...data,campaignId:f.get("campaignId"),acknowledgeBelowCost:f.get("acknowledgeBelowCost")==="yes"});
 case "campaign.confirm":requirePermission(actor,"campaign.publish",storeId);return confirmExpiryPrice(db,{...data,campaignId:f.get("campaignId"),confirmedPriceCents:number(f,"confirmedPriceCents"),confirmedBatchCode:f.get("confirmedBatchCode"),priceAvailableInStore:f.get("priceAvailableInStore")==="yes"});
 case "campaign.cancel":requirePermission(actor,"campaign.cancel",storeId);return cancelExpiryCampaign(db,{...data,campaignId:f.get("campaignId")});
 case "warehouse.move":requirePermission(actor,"stock.move",storeId);return warehouseOperation(db,{...movement(),kind:"move",toLocation:f.get("toLocation")||null});
 case "warehouse.hold":requirePermission(actor,"stock.hold",storeId);return holdOperation(db,{...movement(),kind:"hold"});
 case "count.record":{requirePermission(actor,"stock.count",storeId);const scope=f.get("scope")??"";return recordCount(db,{...lot(),id:f.get("id"),expectedVersion:number(f,"expectedVersion"),physical:number(f,"physical"),scope:scope.startsWith("loc:")?"location":scope,location:scope.startsWith("loc:")?scope.slice(4):null});}
 case "receipt.preview":
 case "receipt.import":{
  requirePermission(actor,"stock.receive",storeId);
  const i={supplierId:f.get("supplierId"),externalRef:f.get("externalRef"),raw:f.get("raw"),confirmedUnit:f.get("confirmedUnit")==="each"?"each":""};
  if(typeof i.raw!=="string"||i.raw.length>65536||!i.externalRef||i.externalRef.length>120)throw Error("INVALID_INPUT");
  const request={...data,...i,options:{confirmedUnit:i.confirmedUnit}};
  return action==="receipt.preview"?{preview:previewReceiptImport(db,request),input:i}:importReceiptCsv(db,{...request,token:f.get("token"),confirmed:f.get("confirmed")==="yes"});
 }
 case "receipt.post":
 case "receipt.approve":
 case "receipt.postApproved":
 case "receipt.reject":
 case "receipt.close":{
  const receiptId=f.get("receiptId"),lineId=f.get("lineId");
  if(!db.prepare("SELECT id FROM receipts WHERE id=? AND store_id=?").get(receiptId,storeId))throw Error("FORBIDDEN");
  const ids={...data,receiptId,receiptVersion:number(f,"receiptVersion")};
  if(action==="receipt.close"){requirePermission(actor,"receipt.close",storeId);return closeReceipt(db,ids);}
  if(!db.prepare("SELECT id FROM receipt_lines WHERE id=? AND receipt_id=?").get(lineId,receiptId))throw Error("FORBIDDEN");
  Object.assign(ids,{lineId,lineVersion:number(f,"lineVersion")});
  if(action==="receipt.reject"){requirePermission(actor,"receipt.reject",storeId);return rejectReceiptLine(db,{...ids,reasonCode:f.get("reasonCode")});}
  requirePermission(actor,"stock.receive",storeId);
  if(action==="receipt.post")return postReceiptLine(db,{...ids,observed:{barcode:f.get("barcode"),unit:f.get("unit")||"each",caseBarcode:f.get("caseBarcode")||null,countedUnits:f.get("countedUnits")?number(f,"countedUnits"):null,quantity:number(f,"quantity"),batchCode:f.get("batchCode"),expiryDate:f.get("expiryDate")||null,dateConfirmed:f.get("dateConfirmed")==="yes",netCostCents:f.get("netCostCents")?number(f,"netCostCents"):null}});
  const obs=latestObservation(db,lineId);
  if(!obs||obs.id!==f.get("observationId")||obs.receipt_version!==ids.receiptVersion||obs.line_version!==ids.lineVersion)throw Error("STALE_OBSERVATION");
  const observed=JSON.parse(obs.observed_json);
  if(action==="receipt.approve"){requirePermission(actor,"receipt.approve",storeId);if(f.get("confirmed")!=="yes")throw Error("CONFIRMATION_REQUIRED");return approveReceiptLine(db,{...ids,observed,observationId:obs.id});}
  const approval=db.prepare("SELECT id FROM receipt_approvals WHERE observation_id=?").get(obs.id);
  if(!approval||approval.id!==f.get("approvalId"))throw Error("APPROVAL_NOT_FOUND");
  return postReceiptLine(db,{...ids,observed,approvalId:approval.id});
 }
 case "count.decide":{requirePermission(actor,"stock.adjust",storeId);const countId=f.get("countId");if(!db.prepare("SELECT c.id FROM stock_counts c JOIN lots l ON l.id=c.lot_id WHERE c.id=? AND l.store_id=?").get(countId,storeId))throw Error("FORBIDDEN");return decideCount(db,{...data,countId,decision:f.get("decision"),reasonCode:f.get("reasonCode")});}
 default:throw Error("FORBIDDEN");
 }
}
