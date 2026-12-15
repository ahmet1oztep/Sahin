// Public projection: only current, source-confirmed offers; no internal costs or actor data.
import { catalogImage } from "./central-catalog.mjs";
import { currentStockSnapshot } from "./central-snapshot-service.mjs";
export function publicOffers(db,{storeId,at}){
 const current=currentStockSnapshot(db,{storeId,at});
 if(!current.ready)return {storeId,available:false,offers:[]};
 const s=current.snapshot;
 return {storeId,available:true,validUntil:s.validUntil,revision:s.revision,offers:s.rows.filter(r=>r.offerEligible&&r.offer!=null).map(r=>({id:r.offer.campaignId,productId:r.productId,...catalogImage(db,storeId,r),nameDe:r.nameDe,nameTr:r.nameTr,batchCode:r.batchCode,dateKind:r.dateKind,expiryDate:r.expiryDate,quantity:r.checkoutAvailable,priceCents:r.offer.priceCents,basePriceCents:r.offer.basePriceCents,percent:r.offer.percent}))};
}
