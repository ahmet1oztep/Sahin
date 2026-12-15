// Campaign decisions / Kampanya kararları / Preisaktionen.
import {requirePermission} from "./permissions.mjs";
const cents=n=>Number.isSafeInteger(n)&&n>=0;
const day=s=>{if(typeof s!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(s))throw Error("INVALID_DATE");const t=Date.parse(s+"T00:00:00Z");if(!Number.isFinite(t)||new Date(t).toISOString().slice(0,10)!==s)throw Error("INVALID_DATE");return t/86400000;};
export const defaultCampaignPolicy=Object.freeze({mode:"manual",maxAutoDiscount:30,allowBelowCost:false});
function validatePolicy(p){if(!["manual","automatic"].includes(p.mode)||!Number.isInteger(p.maxAutoDiscount)||p.maxAutoDiscount<0||p.maxAutoDiscount>100||typeof p.allowBelowCost!=="boolean")throw Error("INVALID_POLICY");}
function eligible(lot,asOf){return lot&&Number.isSafeInteger(lot.qty)&&lot.qty>0&&["MHD","USE"].includes(lot.dateKind)&&lot.expiryDate!=null&&day(lot.expiryDate)>=day(asOf);}
function validateDiscount(percent){if(!Number.isInteger(percent)||percent<1||percent>100)throw Error("INVALID_DISCOUNT");}
function price(base,percent){if(!cents(base))throw Error("INVALID_PRICE");return Math.round(base*(100-percent)/100);}
function net(gross,vat){return cents(vat)?Math.round(gross*10000/(10000+vat)):null;}
export function proposeCampaign({id,actor,storeId,lot,asOf,percent,basePriceCents,netCostCents=null,vatBasisPoints=null,policy=defaultCampaignPolicy}){
 requirePermission(actor,"campaign.propose",storeId);validatePolicy(policy);validateDiscount(percent);
 if(typeof id!=="string"||!id||lot?.storeId!==storeId||!eligible(lot,asOf))throw Error("LOT_INELIGIBLE");
 const discountedPriceCents=price(basePriceCents,percent),netPrice=net(discountedPriceCents,vatBasisPoints);
 const costKnown=cents(netCostCents)&&netPrice!==null,belowCost=costKnown?netPrice<netCostCents:null;
 const automatic=policy.mode==="automatic"&&percent<=policy.maxAutoDiscount&&costKnown&&(!belowCost||policy.allowBelowCost);
 return {id,storeId,lotId:lot.id,percent,basePriceCents,discountedPriceCents,status:automatic?"approved":"pending",approvalMode:automatic?"policy":null,approvedBy:null,proposedBy:actor.id,proposedOn:asOf,belowCost};
}
export function approveCampaign({actor,campaign,policy=defaultCampaignPolicy,acknowledgeBelowCost=false}){
 requirePermission(actor,"campaign.approve",campaign.storeId);validatePolicy(policy);
 if(campaign.status!=="pending")throw Error("INVALID_TRANSITION");
 if(campaign.belowCost===true&&(!policy.allowBelowCost||!acknowledgeBelowCost))throw Error("BELOW_COST_NOT_ALLOWED");
 if(campaign.belowCost===null)throw Error("MISSING_COST");
 return {...campaign,status:"approved",approvalMode:"manual",approvedBy:actor.id};
}
export function publishCampaign({actor,campaign,lot,asOf,currentPriceCents,netCostCents,vatBasisPoints,policy=defaultCampaignPolicy}){
 requirePermission(actor,"campaign.publish",campaign.storeId);validatePolicy(policy);
 if(campaign.status!=="approved"||lot?.id!==campaign.lotId||lot.storeId!==campaign.storeId||!eligible(lot,asOf))throw Error("NOT_PUBLISHABLE");
 if(currentPriceCents!==campaign.basePriceCents)throw Error("PRICE_CHANGED");
 validateDiscount(campaign.percent);
 const gross=price(currentPriceCents,campaign.percent),n=net(gross,vatBasisPoints);
 if(!cents(netCostCents)||n===null)throw Error("MISSING_COST");
 if(n<netCostCents&&!policy.allowBelowCost)throw Error("BELOW_COST_NOT_ALLOWED");
 if(campaign.approvalMode==="policy"&&(policy.mode!=="automatic"||campaign.percent>policy.maxAutoDiscount))throw Error("POLICY_CHANGED");
 return {...campaign,status:"published",discountedPriceCents:gross,publishedBy:actor.id,publishedOn:asOf};
}
export function cancelCampaign({actor,campaign}){requirePermission(actor,"campaign.cancel",campaign.storeId);if(!["pending","approved","published"].includes(campaign.status))throw Error("INVALID_TRANSITION");return {...campaign,status:"cancelled",cancelledBy:actor.id};}
export function isOfferVisible(campaign,lot,asOf){return campaign.status==="published"&&lot?.id===campaign.lotId&&lot.storeId===campaign.storeId&&eligible(lot,asOf);}
