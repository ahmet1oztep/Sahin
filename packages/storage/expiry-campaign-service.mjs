// Date-based expiry campaign preparation; publication requires explicit price confirmation.
import { randomUUID } from "node:crypto";
import { transaction,actorFromDb,requireClock,businessDay,writeAudit,outbox } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { auditEvent } from "../domain/audit.mjs";
import { proposeCampaign,approveCampaign,publishCampaign,cancelCampaign } from "../domain/campaigns.mjs";
import { expiryDiscountSuggestion } from "../core/expiry-discount.mjs";
import { requireDay } from "../core/calendar.mjs";
import { readStockModel } from "./stock-read-model.mjs";
import { campaignContext,campaignFromRow,publishedOfferForRow } from "./campaign-stock.mjs";
function context(db,r,action){
 requireClock(r.at);
 const actor=actorFromDb(db,r.actorId);requirePermission(actor,action,r.storeId);
 const store=db.prepare("SELECT timezone FROM stores WHERE id=?").get(r.storeId);
 if(!store)throw Error("STORE_NOT_FOUND");
 const asOf=businessDay(r.at,store.timezone);
 const model=readStockModel(db,{storeId:r.storeId,asOf,at:r.at});
 if(!model.publicationReady)throw Error("STOCK_NOT_READY");
 const row=model.rows.find(x=>x.lotId===r.lotId);
 if(!row?.offerEligible)throw Error("LOT_INELIGIBLE");
 return {actor,row,...campaignContext(db,{row,storeId:r.storeId,asOf})};
}
function audit(db,r,actor,action,campaign){
 writeAudit(db,auditEvent({id:randomUUID(),actor,action,storeId:r.storeId,targetId:campaign.id,at:r.at,after:{status:campaign.status,discountPercent:campaign.percent,priceCents:campaign.discountedPriceCents},correlationId:campaign.id}));
}
export function prepareExpiryCampaign(db,r){
 return transaction(db,()=>{
  const c=context(db,r,"campaign.propose");
  const prior=db.prepare("SELECT * FROM campaigns WHERE store_id=? AND lot_id=? AND status IN('pending','approved','published')").get(r.storeId,r.lotId);
  const days=requireDay(c.row.expiryDate)-requireDay(c.asOf);
  // Date-only offer policy, not a claim of demand forecast.
  const percent=expiryDiscountSuggestion(days,c.row.checkoutAvailable);
  if(percent===null)throw Error("NO_EXPIRY_DISCOUNT");
  if(prior){
   const old=campaignFromRow(prior);
   const unchanged=old.percent===percent&&old.basePriceCents===c.currentPriceCents&&old.netCostCents===c.netCostCents&&old.vatBasisPoints===c.vatBasisPoints;
   if(unchanged&&(old.status!=="published"||publishedOfferForRow(db,{row:c.row,storeId:r.storeId,asOf:c.asOf,at:r.at})))return old;
   const cancelled=cancelCampaign({actor:c.actor,campaign:old});
   db.prepare("UPDATE campaigns SET status='cancelled',cancelled_by=? WHERE id=?").run(c.actor.id,old.id);
   audit(db,r,c.actor,"campaign.cancel",cancelled);
   outbox(db,{id:"cancel:"+old.id,storeId:r.storeId,type:"campaign.cancelled",targetId:old.id,payload:{campaignId:old.id,lotId:old.lotId},at:r.at});
  }
  const campaign=proposeCampaign({id:randomUUID(),actor:c.actor,storeId:r.storeId,lot:c.lot,asOf:c.asOf,percent,basePriceCents:c.currentPriceCents,netCostCents:c.netCostCents,vatBasisPoints:c.vatBasisPoints,policy:c.policy});
  db.prepare("INSERT INTO campaigns(id,store_id,lot_id,percent,base_price_cents,discounted_price_cents,status,approval_mode,proposed_by,proposed_on,net_cost_cents,vat_basis_points,below_cost_acknowledged) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)").run(campaign.id,r.storeId,r.lotId,percent,campaign.basePriceCents,campaign.discountedPriceCents,campaign.status,campaign.approvalMode,c.actor.id,c.asOf,campaign.netCostCents,campaign.vatBasisPoints,campaign.belowCostAcknowledged?1:0);
  audit(db,r,c.actor,"campaign.propose",campaign);
  return campaign;
 });
}
function findCampaign(db,r){
 const c=db.prepare("SELECT * FROM campaigns WHERE id=? AND store_id=?").get(r.campaignId,r.storeId);
 if(!c)throw Error("CAMPAIGN_NOT_FOUND");
 return campaignFromRow(c);
}
export function approveExpiryCampaign(db,r){
 return transaction(db,()=>{
  const campaign=findCampaign(db,r),c=context(db,{...r,lotId:campaign.lotId},"campaign.approve");
  if(campaign.basePriceCents!==c.currentPriceCents||campaign.netCostCents!==c.netCostCents||campaign.vatBasisPoints!==c.vatBasisPoints)throw Error("CAMPAIGN_REPROPOSAL_REQUIRED");
  const a=approveCampaign({actor:c.actor,campaign,policy:c.policy,acknowledgeBelowCost:r.acknowledgeBelowCost===true});
  db.prepare("UPDATE campaigns SET status=?,approval_mode=?,approved_by=?,below_cost_acknowledged=? WHERE id=?").run(a.status,a.approvalMode,a.approvedBy,a.belowCostAcknowledged?1:0,a.id);
  audit(db,r,c.actor,"campaign.approve",a);return a;
 });
}
export function confirmExpiryPrice(db,r){
 return transaction(db,()=>{
  const campaign=findCampaign(db,r),c=context(db,{...r,lotId:campaign.lotId},"campaign.publish");
  if(r.priceAvailableInStore!==true||r.confirmedPriceCents!==campaign.discountedPriceCents||r.confirmedBatchCode!==c.row.batchCode)throw Error("PRICE_CONFIRMATION_REQUIRED");
  if(campaign.status==="published"){
   const v=db.prepare("SELECT * FROM campaign_price_confirmations WHERE campaign_id=?").get(campaign.id);
   if(v?.price_cents===r.confirmedPriceCents&&publishedOfferForRow(db,{row:c.row,storeId:r.storeId,asOf:c.asOf,at:r.at}))return campaign;
   throw Error("PRICE_CONFIRMATION_CONFLICT");
  }
  const a=publishCampaign({campaign,...c});
  db.prepare("INSERT INTO campaign_price_confirmations VALUES(?,?,?,?)").run(a.id,r.confirmedPriceCents,c.actor.id,r.at);
  db.prepare("UPDATE campaigns SET status='published',published_by=?,published_on=? WHERE id=?").run(c.actor.id,c.asOf,a.id);
  audit(db,r,c.actor,"campaign.publish",a);
  outbox(db,{id:"offer:"+a.id,storeId:r.storeId,type:"campaign.published",targetId:a.id,payload:{campaignId:a.id,lotId:a.lotId},at:r.at});
  return a;
 });
}
export function cancelExpiryCampaign(db,r){
 return transaction(db,()=>{
  requireClock(r.at);
  const actor=actorFromDb(db,r.actorId),campaign=findCampaign(db,r);
  const a=cancelCampaign({actor,campaign});
  db.prepare("UPDATE campaigns SET status='cancelled',cancelled_by=? WHERE id=?").run(actor.id,a.id);
  audit(db,r,actor,"campaign.cancel",a);
  outbox(db,{id:"cancel:"+a.id,storeId:r.storeId,type:"campaign.cancelled",targetId:a.id,payload:{campaignId:a.id,lotId:a.lotId},at:r.at});
  return a;
 });
}
