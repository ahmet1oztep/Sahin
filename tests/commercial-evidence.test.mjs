import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { importPosDocument } from "../packages/storage/pos-adapter-service.mjs";
import { normalizePosEvent } from "../packages/domain/pos.mjs";
import { commercialEvidence } from "../packages/storage/commercial-evidence.mjs";
import { warehouseOperation } from "../packages/storage/warehouse-service.mjs";
import { recordCount,decideCount } from "../packages/storage/count-service.mjs";
import { renderApp } from "../apps/runtime/ui/staff-view.mjs";

function fixture(){
 const db=new DatabaseSync(":memory:");loadSchema(db);
 db.exec("INSERT INTO stores(id,name,timezone) VALUES('s','Synthetic','Europe/Berlin'),('other','Other','Europe/Berlin'); INSERT INTO staff(id,role) VALUES('m','manager'),('w','warehouse'),('c','cashier'); INSERT INTO staff_stores VALUES('m','s'),('w','s'),('c','s'); INSERT INTO products(id,internal_code,name_de,name_tr,price_cents) VALUES('p','I001','Milch','Süt',999); INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('l','s','p','A','USE','2026-12-14'); INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('opening','l','RECEIPT',20); INSERT INTO lot_costs VALUES('l',75,700); INSERT INTO pos_sources VALUES('s','pos','shelf_and_unallocated',1);");
 return db;
}
const at="2026-12-15T10:00:00Z";
const report=db=>commercialEvidence(db,{actorId:"m",storeId:"s",at});
function sale(db,id,when,quantity,amounts={},batchCode="A"){
 const line={id:"1",quantity,barcode:"I001",codeKind:"internal",batchCode,...amounts};
 return importPosDocument(db,{id,status:"finalized",kind:"sale",occurredAt:when,lines:[line]},{actorId:"c",storeId:"s",sourceId:"pos",at:when});
}
test("commercial evidence uses actual optional POS amounts, not current product price",()=>{
 const db=fixture();
 try{
  const when="2026-12-12T10:00:00Z";
  const posted=sale(db,"sale1",when,3,{grossLineCents:450,discountLineCents:150});
  assert.equal(posted.status,"posted");
  assert.equal(sale(db,"sale1",when,3,{grossLineCents:450,discountLineCents:150}).replayed,true);
  const returned=importPosDocument(db,{id:"return1",status:"finalized",kind:"return",occurredAt:when,lines:[{id:"1",quantity:1,originalDocumentId:"sale1",originalLineId:"1",batchCode:"A",grossLineCents:150}]},{actorId:"c",storeId:"s",sourceId:"pos",at:when});
  assert.equal(returned.status,"posted");
  const {current,prior}=report(db);
  assert.equal(current.from,"2026-12-08");assert.equal(current.to,"2026-12-14");
  assert.equal(prior.from,"2026-12-01");assert.equal(prior.to,"2026-12-07");
  assert.equal(current.saleUnits,3);assert.equal(current.saleGrossCents,450);
  assert.equal(current.refundCents,150);assert.equal(current.recordedNetGrossCents,300);
  assert.equal(current.discountCents,150);assert.equal(current.discountedUnits,3);assert.equal(current.discountedGrossCents,450);assert.equal(current.discountedUnknownGrossUnits,0);
  assert.equal(current.confirmedNearDateUnits,3);
  assert.equal(prior.recordedNetGrossCents,null);
  // A legacy document has no monetary evidence; do not turn the catalogue price into revenue.
  assert.equal(sale(db,"legacy","2026-12-13T10:00:00Z",2).status,"posted");
  const after=report(db).current;
  assert.equal(after.saleUnknownUnits,2);assert.equal(after.saleGrossCents,450);
  assert.equal(after.recordedNetGrossCents,null);assert.equal(after.discountUnknownUnits,2);
  assert.equal(sale(db,"discount-no-price","2026-12-13T11:00:00Z",1,{discountLineCents:40}).status,"posted");
  const partial=report(db).current;
  assert.equal(partial.discountedUnits,4);assert.equal(partial.discountedGrossCents,450);assert.equal(partial.discountedUnknownGrossUnits,1);
  assert.equal(partial.discountCents,190);
  assert.throws(()=>commercialEvidence(db,{actorId:"w",storeId:"s",at}),/FORBIDDEN/);
  assert.throws(()=>commercialEvidence(db,{actorId:"m",storeId:"other",at}),/FORBIDDEN/);
 }finally{db.close();}
});
test("optional amounts validate without changing legacy normalized fingerprints",()=>{
 const base={sourceId:"pos",externalId:"x",kind:"sale",lines:[{lineRef:"1",quantity:1,barcode:"I001",codeKind:"internal"}]};
 const plain=normalizePosEvent(base);
 assert.deepEqual(plain,[{lineRef:"1",quantity:1,barcode:"I001",codeKind:"internal",batchCode:null}]);
 assert.deepEqual(normalizePosEvent({...base,lines:[{...base.lines[0],grossLineCents:null}]}),plain);
 for(const grossLineCents of [-1,1.5,"50",Infinity,1000000000001])
  assert.throws(()=>normalizePosEvent({...base,lines:[{...base.lines[0],grossLineCents}]}),/INVALID_POS_LINE/);
 assert.equal(normalizePosEvent({...base,lines:[{...base.lines[0],grossLineCents:0,discountLineCents:0}]})[0].grossLineCents,0);
});
test("recorded waste and approved counts use historical evidence; reports stay manager scoped",()=>{
 const db=fixture();
 try{
  const version=()=>db.prepare("SELECT version FROM lots WHERE id='l'").get().version;
  warehouseOperation(db,{actorId:"m",id:"old-waste",lotId:"l",kind:"dispose",quantity:2,reasonCode:"damage",at:"2026-12-05T10:00:00Z",expectedVersion:version()});
  warehouseOperation(db,{actorId:"m",id:"new-waste",lotId:"l",kind:"dispose",quantity:1,reasonCode:"expiry",at:"2026-12-12T10:00:00Z",expectedVersion:version()});
  recordCount(db,{actorId:"w",id:"count1",lotId:"l",physical:15,expectedVersion:version(),at:"2026-12-13T10:00:00Z"});
  decideCount(db,{actorId:"m",countId:"count1",decision:"approved",reasonCode:"count_difference",at:"2026-12-13T11:00:00Z"});
  db.exec("UPDATE lot_costs SET net_cost_cents=999 WHERE lot_id='l'");
  const {current,prior}=report(db);
  assert.equal(prior.waste.knownCostCents,150);assert.equal(current.waste.knownCostCents,75);
  assert.equal(current.countMissingUnits,2);assert.equal(current.countExtraUnits,0);
  const actor={id:"m",role:"manager",active:true,storeIds:["s"],allStores:false};
  const html=renderApp(db,{actor,storeId:"s",at,lang:"tr",screen:"commercial",q:""});
  assert.match(html,/İşletme sonuçları/);assert.match(html,/2026-12-08/);assert.match(html,/Sayım farkı parasal zarara çevrilmez/);
  const denied=renderApp(db,{actor:{...actor,id:"w",role:"warehouse"},storeId:"s",at,lang:"tr",screen:"commercial",q:""});
  assert.doesNotMatch(denied,/İşletme sonuçları|Tutarı bilinen brüt satış/);
 }finally{db.close();}
});
