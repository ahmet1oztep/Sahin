// Validate every transferred row; never trust supplied availability arithmetic.
import { gtinKey } from "../domain/barcode.mjs";
import { stockAvailability } from "../core/availability.mjs";
import { discountedCents } from "../core/money.mjs";
import { requireDay } from "../core/calendar.mjs";
const integer=n=>Number.isSafeInteger(n)&&n>=0;
const text=(v,max=160)=>typeof v==="string"&&v.length>0&&v.length<=max;
export function utcMillis(value){
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value))throw Error("INVALID_TIMESTAMP");
 const n=Date.parse(value);
 if(!Number.isFinite(n)||new Date(n).toISOString()!==value.replace(/Z$/,value.includes(".")?"Z":".000Z"))throw Error("INVALID_TIMESTAMP");
 return n;
}
export function validateSnapshot(s,{storeId,timezone,receivedAt}){
 const now=utcMillis(receivedAt);
 if(!s||s.schemaVersion!==2||s.scope!=="full_store_lot_snapshot"||s.storeId!==storeId||!integer(s.revision)||s.revision<1||!integer(s.pendingPosReviews)||typeof s.publicationReady!=="boolean"||!Array.isArray(s.rows)||s.rows.length>50000||typeof s.feed?.ready!=="boolean")throw Error("INVALID_SNAPSHOT");
 const captured=utcMillis(s.capturedAt);
 if(captured>now)throw Error("FUTURE_SNAPSHOT");
 requireDay(s.businessDate);
 const day=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(captured)).map(p=>[p.type,p.value]));
 if(s.businessDate!==day.year+"-"+day.month+"-"+day.day)throw Error("BUSINESS_DATE_MISMATCH");
 if(s.feed.ready){
  const end=utcMillis(s.validUntil);
  if(s.feed.validUntil!==s.validUntil||end<=captured||end-captured>300000||!text(s.feed.sourceId,80)||!integer(s.feed.throughSequence))throw Error("INVALID_FEED");
 }else if(s.validUntil!==null||s.feed.validUntil!==null)throw Error("INVALID_FEED");
 if(s.publicationReady!==(s.feed.ready&&s.pendingPosReviews===0))throw Error("INVALID_READINESS");
 const ids=new Set(),products=new Map(),campaigns=new Set();
 for(const r of s.rows){
  if(!r||!text(r.lotId)||ids.has(r.lotId)||!text(r.productId)||!text(r.nameDe,300)||!text(r.nameTr,300)||!text(r.batchCode,80)||!integer(r.version)||r.version<1||!integer(r.priceCents)||typeof r.batchVerified!=="boolean"||typeof r.offerEligible!=="boolean"||!["MHD","USE","NONE","UNKNOWN"].includes(r.dateKind))throw Error("INVALID_ROW");
  ids.add(r.lotId);
  if((r.gtin!==null&&(!text(r.gtin,64)||!gtinKey(r.gtin)))||(r.internalCode!==null&&!text(r.internalCode,64))||(r.gtin===null&&r.internalCode===null))throw Error("INVALID_PRODUCT");
  if(["MHD","USE"].includes(r.dateKind))requireDay(r.expiryDate);else if(r.expiryDate!==null)throw Error("INVALID_DATE");
  const a=stockAvailability({qty:r.physical,heldQty:r.held,dateKind:r.dateKind,expiryDate:r.expiryDate},s.businessDate);
  if(["physical","held","available","blocked","review"].some(k=>r[k]!==a[k])||!integer(r.shelfAvailable)||!integer(r.checkoutAvailable)||r.shelfAvailable>r.checkoutAvailable||r.checkoutAvailable>r.available||r.offerEligible!==(r.batchVerified&&a.daysLeft!==null&&r.checkoutAvailable>0))throw Error("INVALID_AVAILABILITY");
  if(r.offer!=null){const o=r.offer;if(campaigns.has(o.campaignId))throw Error("DUPLICATE_CAMPAIGN");campaigns.add(o.campaignId);if(!r.offerEligible||!text(o.campaignId)||!Number.isSafeInteger(o.percent)||o.percent<1||o.percent>100||o.basePriceCents!==r.priceCents||o.priceCents!==discountedCents(r.priceCents,o.percent)||o.priceCents>=r.priceCents)throw Error("INVALID_OFFER");}
  const p=JSON.stringify([r.gtin===null?null:gtinKey(r.gtin),r.internalCode,r.nameDe,r.nameTr,r.priceCents]);
  if(products.has(r.productId)&&products.get(r.productId)!==p)throw Error("INCONSISTENT_PRODUCT");
  products.set(r.productId,p);
 }
 return s;
}
