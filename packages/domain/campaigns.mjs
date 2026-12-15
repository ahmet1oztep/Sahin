// Campaign decisions / Kampanya kararları / Preisaktionen.
import {requirePermission} from "./permissions.mjs";
import { nonNegativeInteger as cents } from "../core/quantity.mjs";
import { discountedCents as price, netCents as net } from "../core/money.mjs";
import { eligibleDatedLot as eligible } from "../core/lot-date.mjs";
export const defaultCampaignPolicy=Object.freeze({mode:"manual",maxAutoDiscount:30,allowBelowCost:false});
function validatePolicy(p){if(!["manual","automatic"].includes(p.mode)||!Number.isInteger(p.maxAutoDiscount)||p.maxAutoDiscount<0||p.maxAutoDiscount>100||typeof p.allowBelowCost!=="boolean")throw Error("INVALID_POLICY");}
function validateDiscount(percent){if(!Number.isInteger(percent)||percent<1||percent>100)throw Error("INVALID_DISCOUNT");}
export function proposeCampaign({id,actor,storeId,lot,asOf,percent,basePriceCents,netCostCents=null,vatBasisPoints=null,policy=defaultCampaignPolicy}){
 requirePermission(actor,"campaign.propose",storeId);validatePolicy(policy);validateDiscount(percent);
 if(typeof id!=="string"||!id||lot?.storeId!==storeId||!eligible(lot,asOf))throw Error("LOT_INELIGIBLE");
 const discountedPriceCents=price(basePriceCents,percent),netPrice=net(discountedPriceCents,vatBasisPoints);
 if(discountedPriceCents>=basePriceCents)throw Error("NO_EFFECTIVE_DISCOUNT");
 const costKnown=cents(netCostCents)&&netPrice!==null,belowCost=costKnown?netPrice<netCostCents:null;
 const automatic=policy.mode==="automatic"&&percent<=policy.maxAutoDiscount&&costKnown&&(!belowCost||policy.allowBelowCost);
 return {id,storeId,lotId:lot.id,percent,basePriceCents,discountedPriceCents,status:automatic?"approved":"pending",approvalMode:automatic?"policy":null,approvedBy:null,proposedBy:actor.id,proposedOn:asOf,belowCost,netCostCents:costKnown?netCostCents:null,vatBasisPoints:costKnown?vatBasisPoints:null,belowCostAcknowledged:automatic&&belowCost===true};
}
export function approveCampaign({actor,campaign,policy=defaultCampaignPolicy,acknowledgeBelowCost=false}){
 requirePermission(actor,"campaign.approve",campaign.storeId);validatePolicy(policy);
 if(campaign.status!=="pending")throw Error("INVALID_TRANSITION");
 if(campaign.belowCost===true&&(!policy.allowBelowCost||!acknowledgeBelowCost))throw Error("BELOW_COST_NOT_ALLOWED");
 if(campaign.belowCost===null)throw Error("MISSING_COST");
 return {...campaign,status:"approved",approvalMode:"manual",approvedBy:actor.id,belowCostAcknowledged:campaign.belowCost===true&&acknowledgeBelowCost};
}
export function campaignPriceStillValid({campaign,lot,asOf,currentPriceCents,netCostCents,vatBasisPoints,policy=defaultCampaignPolicy}){
 validatePolicy(policy);
 if(!["approved","published"].includes(campaign.status)||lot?.id!==campaign.lotId||lot.storeId!==campaign.storeId||!eligible(lot,asOf))throw Error("NOT_PUBLISHABLE");
 if(currentPriceCents!==campaign.basePriceCents)throw Error("PRICE_CHANGED");
 validateDiscount(campaign.percent);
 const gross=price(currentPriceCents,campaign.percent),n=net(gross,vatBasisPoints);
 if(!cents(netCostCents)||n===null)throw Error("MISSING_COST");
 if(netCostCents!==campaign.netCostCents||vatBasisPoints!==campaign.vatBasisPoints)throw Error("COST_CHANGED_REAPPROVAL_REQUIRED");
 if(n<netCostCents&&(!policy.allowBelowCost||campaign.belowCostAcknowledged!==true))throw Error("BELOW_COST_NOT_ALLOWED");
 if(campaign.approvalMode==="policy"&&(policy.mode!=="automatic"||campaign.percent>policy.maxAutoDiscount))throw Error("POLICY_CHANGED");
 return gross;
}
export function publishCampaign({actor,campaign,...context}){
 requirePermission(actor,"campaign.publish",campaign.storeId);
 if(campaign.status!=="approved")throw Error("NOT_PUBLISHABLE");
 const gross=campaignPriceStillValid({campaign,...context});
 return {...campaign,status:"published",discountedPriceCents:gross,publishedBy:actor.id,publishedOn:context.asOf};
}
export function cancelCampaign({actor,campaign}){requirePermission(actor,"campaign.cancel",campaign.storeId);if(!["pending","approved","published"].includes(campaign.status))throw Error("INVALID_TRANSITION");return {...campaign,status:"cancelled",cancelledBy:actor.id};}
export function isOfferVisible(campaign,lot,asOf){return campaign.status==="published"&&lot?.id===campaign.lotId&&lot.storeId===campaign.storeId&&eligible(lot,asOf);}
