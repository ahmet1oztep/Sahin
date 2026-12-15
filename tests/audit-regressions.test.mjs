import test from "node:test";
import assert from "node:assert/strict";
import { planReceipt } from "../packages/domain/receiving.mjs";
import { previewCatalog } from "../packages/integration/catalog.mjs";
const actor={id:"w",role:"warehouse",active:true,storeIds:["s"]};
const manager={...actor,id:"m",role:"manager"};
const expected={productId:"p",gtin:"4006381333931",expectedQty:12,dateKind:"USE"};
const observed={barcode:expected.gtin,unit:"each",quantity:12,countedUnits:10,batchCode:"A",expiryDate:"2026-12-22",dateConfirmed:true};
const input={actor,storeId:"s",deliveryId:"d",lineId:"l",receiptVersion:1,lineVersion:1,expected,observed,asOf:"2026-12-15"};
test("counted quantity is posted after scoped approval",()=>{
 const p=planReceipt(input);assert.equal(p.quantity,10);assert.equal(p.status,"awaiting_approval");
 const approval={actor:manager,storeId:"s",deliveryId:"d",lineId:"l",quantity:10,declaredQuantity:12,countedUnits:10,codes:"quantity_difference",expiryDate:observed.expiryDate,batchCode:"A",productId:"p",dateKind:"USE",netCostCents:null,receiptVersion:1,lineVersion:1,approvedOn:input.asOf};
 assert.equal(planReceipt({...input,approval}).event.delta,10);
 assert.throws(()=>planReceipt({...input,approval:{...approval,declaredQuantity:10}}));
 assert.throws(()=>planReceipt({...input,receiptVersion:2,approval}),/STALE_APPROVAL/);
 assert.throws(()=>planReceipt({...input,observed:{...observed,countedUnits:-1}}));
 assert.equal(planReceipt({...input,observed:{...observed,countedUnits:0}}).status,"blocked");
});
test("no date is distinct from unknown date",()=>{
 const i={...input,expected:{...expected,dateKind:"NONE"},observed:{...observed,quantity:12,countedUnits:12,expiryDate:null,dateConfirmed:false}};
 assert.equal(planReceipt(i).status,"ready");assert.equal(planReceipt({...i,expected:{...i.expected,dateKind:"UNKNOWN"}}).status,"blocked");
});
test("GTIN equivalent codes duplicate; invalid checksum rejected",()=>{
 const r=previewCatalog("SKU;EAN;Name;Preis\n1;4006381333931;A;1\n2;04006381333931;B;1\n3;4006381333932;C;1");
 assert.equal(r.accepted,1);assert.equal(r.rejected,2);
});
test("explicit internal catalog code can be received",()=>{
 const r=planReceipt({...input,expected:{...expected,barcodeKind:"internal",internalCode:"LOCAL-1",dateKind:"NONE"},observed:{...observed,barcode:"LOCAL-1",quantity:12,countedUnits:12,expiryDate:null}});
 assert.equal(r.status,"ready");
});

import { managementReport } from "../packages/domain/management.mjs";
import { proposeCampaign, approveCampaign, publishCampaign } from "../packages/domain/campaigns.mjs";
test("date-free stock is available, unknown date is review",()=>{
 const [r]=managementReport({products:[{id:"p",priceCents:100}],lots:[{id:"l",productId:"p",qty:12,dateKind:"NONE",expiryDate:null},{id:"x",productId:"p",qty:3,dateKind:"UNKNOWN",expiryDate:null}],history:[],asOf:input.asOf});
 assert.equal(r.available,12);assert.equal(r.review,3);
});
test("changed acquisition cost invalidates campaign approval",()=>{
 const lot={id:"l",storeId:"s",qty:10,dateKind:"USE",expiryDate:"2026-12-22"};
 const p=proposeCampaign({id:"c",actor:manager,storeId:"s",lot,asOf:input.asOf,percent:30,basePriceCents:200,netCostCents:80,vatBasisPoints:700});
 const a=approveCampaign({actor:manager,campaign:p});
 assert.throws(()=>publishCampaign({actor:manager,campaign:a,lot,asOf:input.asOf,currentPriceCents:200,netCostCents:130,vatBasisPoints:700,policy:{mode:"manual",maxAutoDiscount:30,allowBelowCost:true}}),/COST_CHANGED/);
});

import { openIssue, managerQueue, issueSummary } from "../packages/domain/incidents.mjs";
test("incident sources support cashier and manager queue is store-scoped",()=>{
 const cashier={id:"c",role:"cashier",active:true,storeIds:["s"]};
 const issue=openIssue({id:"i",actor:cashier,storeId:"s",source:"sale",sourceId:"sale1",code:"connection_lost",at:"2026-12-15T10:00:00Z"});
 assert.equal(issue.deliveryId,null);assert.equal(issue.source,"sale");
 assert.throws(()=>managerQueue([issue],"s",cashier),/FORBIDDEN/);
 assert.throws(()=>issueSummary([issue],"other",manager),/FORBIDDEN/);
 assert.equal(issueSummary([issue],"s",manager).total,1);
});
