// Common campaign data and read-time publication validation.
import { defaultCampaignPolicy,campaignPriceStillValid } from "../domain/campaigns.mjs";
import { businessDay } from "./db-helpers.mjs";
import { knownUnitCost } from "./receipt-costs.mjs";
export function storeCampaignPolicy(db,storeId){
 const p=db.prepare("SELECT * FROM store_campaign_policy WHERE store_id=?").get(storeId);
 return p?{mode:p.mode,maxAutoDiscount:p.max_auto_discount,allowBelowCost:p.allow_below_cost===1}:defaultCampaignPolicy;
}
export function campaignFromRow(c){
 return {id:c.id,storeId:c.store_id,lotId:c.lot_id,percent:c.percent,basePriceCents:c.base_price_cents,discountedPriceCents:c.discounted_price_cents,status:c.status,approvalMode:c.approval_mode,approvedBy:c.approved_by,proposedBy:c.proposed_by,proposedOn:c.proposed_on,belowCost:c.net_cost_cents==null?null:Math.round(c.discounted_price_cents*10000/(10000+c.vat_basis_points))<c.net_cost_cents,netCostCents:c.net_cost_cents,vatBasisPoints:c.vat_basis_points,belowCostAcknowledged:c.below_cost_acknowledged===1};
}
export function campaignContext(db,{row,storeId,asOf}){
 const cost=db.prepare("SELECT * FROM lot_costs WHERE lot_id=?").get(row.lotId);
 const unitCost=knownUnitCost(db,row.lotId);
 return {lot:{id:row.lotId,storeId,qty:row.offerEligible?row.checkoutAvailable:0,heldQty:0,dateKind:row.dateKind,expiryDate:row.expiryDate},asOf,currentPriceCents:row.priceCents,netCostCents:cost&&cost.net_cost_cents===unitCost?unitCost:null,vatBasisPoints:cost?.vat_basis_points??null,policy:storeCampaignPolicy(db,storeId)};
}
// Prefetch only published, non-revoked evidence once per stock snapshot.
export function publishedCampaignEvidence(db,storeId,timezone){
 const rows=db.prepare("SELECT c.*,v.price_cents confirmed_price,v.confirmed_at FROM campaigns c JOIN campaign_price_confirmations v ON v.campaign_id=c.id LEFT JOIN campaign_price_revocations r ON r.campaign_id=c.id WHERE c.store_id=? AND c.status='published' AND r.campaign_id IS NULL").all(storeId);
 return {byLot:new Map(rows.map(c=>[c.lot_id,c])),timezone};
}
export function publishedOfferForRow(db,{row,storeId,asOf,at,evidence=null}){
 if(!row.offerEligible)return null;
 const c=evidence?evidence.byLot.get(row.lotId):db.prepare("SELECT c.*,v.price_cents confirmed_price,v.confirmed_at FROM campaigns c JOIN campaign_price_confirmations v ON v.campaign_id=c.id WHERE c.store_id=? AND c.lot_id=? AND c.status='published'").get(storeId,row.lotId);
 if(!c||c.confirmed_price!==c.discounted_price_cents||Date.parse(c.confirmed_at)>Date.parse(at)||!evidence&&db.prepare("SELECT 1 FROM campaign_price_revocations WHERE campaign_id=?").get(c.id))return null;
 const timezone=evidence?.timezone??db.prepare("SELECT timezone FROM stores WHERE id=?").get(storeId).timezone;
 if(businessDay(c.confirmed_at,timezone)!==asOf)return null;
 const campaign=campaignFromRow(c);
 try{
  const price=campaignPriceStillValid({campaign,...campaignContext(db,{row,storeId,asOf})});
  if(price!==c.confirmed_price)return null;
  return {campaignId:c.id,percent:c.percent,priceCents:price,basePriceCents:row.priceCents};
 }catch{return null;}
}
