import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadCentralSchema,acceptStockSnapshot } from "../packages/storage/central-snapshot-service.mjs";
import { signSnapshot } from "../packages/integration/snapshot-signature.mjs";
import { buildStockSnapshot } from "../packages/integration/stock-snapshot.mjs";
import { setOfferSubscription } from "../packages/storage/offer-subscriptions.mjs";
import { queueOfferNotifications,nextOfferNotification,recordNotificationResult,validateNotificationClaim } from "../packages/storage/offer-notifications.mjs";
const at="2026-12-15T10:00:00Z",key=Buffer.alloc(32,4);
function fixture(){
 const db=new DatabaseSync(":memory:");loadCentralSchema(db);db.exec("INSERT INTO central_stores(id,timezone) VALUES('s','Europe/Berlin')");
 const s=buildStockSnapshot({storeId:"s",asOf:"2026-12-15",capturedAt:at,products:[{id:"p",gtin:"4006381333931",nameDe:"Milch",nameTr:"Süt",priceCents:200}],lots:[{id:"l",storeId:"s",productId:"p",batchCode:"A",dateKind:"USE",expiryDate:"2026-12-16",qty:10,heldQty:0,version:2,batchVerified:true,shelfQty:10,checkoutQty:10}],pendingPosReviews:0,feed:{ready:true,sourceId:"pos1",throughSequence:1,validUntil:"2026-12-15T10:05:00Z"}});
 s.revision=1;s.rows[0].offer={campaignId:"offer1",percent:30,priceCents:140,basePriceCents:200};
 const json=JSON.stringify(s);acceptStockSnapshot(db,{json,signature:signSnapshot(json,key)},{storeId:"s",key,receivedAt:at});return db;
}
test("verified opt-in, duplicate suppression, retry and expiry",()=>{
 const db=fixture();try{
 const r={id:"u1",storeId:"s",language:"tr",active:true,at};
 assert.throws(()=>setOfferSubscription(db,r),/VERIFIED_CONSENT_REQUIRED/);
 setOfferSubscription(db,{...r,verifiedOptIn:true});
 assert.equal(queueOfferNotifications(db,r).added,1);assert.equal(queueOfferNotifications(db,r).added,0);
 const n=nextOfferNotification(db,r);assert.equal(n.offer.name,"Süt");assert.equal(n.offer.priceCents,140);
 assert.equal(nextOfferNotification(db,r),null);
 assert.equal(validateNotificationClaim(db,{id:n.id,claimToken:n.claimToken,at}).id,n.id);
 assert.equal(recordNotificationResult(db,{id:n.id,claimToken:n.claimToken,at,accepted:false}).state,"pending");
 assert.equal(nextOfferNotification(db,r),null);
 const later="2026-12-15T10:00:11Z";
 const retry=nextOfferNotification(db,{at:later});assert.equal(retry.id,n.id);
 assert.equal(recordNotificationResult(db,{id:n.id,claimToken:n.claimToken,at:later,accepted:true}).state,"stale");
 assert.equal(recordNotificationResult(db,{id:n.id,claimToken:retry.claimToken,at:later,accepted:true}).state,"sent");
 assert.equal(queueOfferNotifications(db,r).added,0);
 setOfferSubscription(db,{...r,id:"u2",verifiedOptIn:true});queueOfferNotifications(db,r);
 assert.equal(nextOfferNotification(db,{at:"2026-12-15T10:05:00Z"}),null);
 }finally{db.close();}
});
test("withdrawal cancels pending messages",()=>{
 const db=fixture();try{
 const r={id:"u1",storeId:"s",language:"de",active:true,verifiedOptIn:true,at};
 setOfferSubscription(db,r);queueOfferNotifications(db,r);
 setOfferSubscription(db,{...r,active:false,at:"2026-12-15T10:00:01Z"});
 assert.equal(nextOfferNotification(db,r),null);
 assert.equal(db.prepare("SELECT state FROM offer_notifications").get().state,"cancelled");
 }finally{db.close();}
});

test("newer consent replay advances timestamp and language change does not duplicate campaign",()=>{
 const db=fixture();try{
 const r={id:"u",storeId:"s",language:"de",active:true,verifiedOptIn:true,at};
 setOfferSubscription(db,r);queueOfferNotifications(db,r);
 setOfferSubscription(db,{...r,at:"2026-12-15T10:00:10Z"});
 assert.throws(()=>setOfferSubscription(db,{...r,active:false,at:"2026-12-15T10:00:05Z"}),/SUBSCRIPTION_CONFLICT/);
 setOfferSubscription(db,{...r,language:"tr",at:"2026-12-15T10:00:11Z"});
 assert.equal(queueOfferNotifications(db,{...r,at:"2026-12-15T10:00:11Z"}).added,0);
 assert.equal(nextOfferNotification(db,{at:"2026-12-15T10:00:11Z"}).offer.name,"Süt");
 }finally{db.close();}
});
