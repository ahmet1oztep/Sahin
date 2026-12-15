import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadCentralSchema,acceptStockSnapshot,currentStockSnapshot } from "../packages/storage/central-snapshot-service.mjs";
import { signSnapshot } from "../packages/integration/snapshot-signature.mjs";
import { buildStockSnapshot } from "../packages/integration/stock-snapshot.mjs";
const at="2026-12-15T10:00:00Z",later="2026-12-15T10:01:00Z";
const key=Buffer.alloc(32,7); // Synthetic test key, never used in production.
function snapshot(revision=1,ready=true){
 return {...buildStockSnapshot({storeId:"s",asOf:"2026-12-15",capturedAt:at,products:[{id:"p",gtin:"4006381333931",nameDe:"Milch",nameTr:"Süt",priceCents:200}],lots:[{id:"l",storeId:"s",productId:"p",batchCode:"A",dateKind:"USE",expiryDate:"2026-12-16",qty:10,heldQty:2,version:2,batchVerified:true,shelfQty:4,checkoutQty:8}],pendingPosReviews:ready?0:1,feed:{ready:true,sourceId:"pos1",throughSequence:1,validUntil:"2026-12-15T10:05:00Z"}}),revision};
}
function send(db,s,k=key){const json=JSON.stringify(s);return acceptStockSnapshot(db,{json,signature:signSnapshot(json,k)},{storeId:"s",key,receivedAt:later});}
function fixture(){const db=new DatabaseSync(":memory:");loadCentralSchema(db);db.exec("INSERT INTO central_stores(id,timezone) VALUES('s','Europe/Berlin'),('x','Europe/Berlin')");return db;}
test("central receiver rejects tampering, wrong store, stale and conflicting revisions",()=>{
 const db=fixture();try{
 assert.throws(()=>send(db,snapshot(),Buffer.alloc(32,9)),/INVALID_SIGNATURE/);
 assert.throws(()=>send(db,{...snapshot(),storeId:"x"}),/INVALID_SNAPSHOT/);
 assert.equal(send(db,snapshot()).revision,1);assert.equal(send(db,snapshot()).replayed,true);
 const bad=snapshot();bad.rows[0].available=99;assert.throws(()=>send(db,bad),/INVALID_AVAILABILITY/);
 assert.throws(()=>send(db,{...snapshot(),rows:[]}),/SNAPSHOT_CONFLICT/);
 send(db,{...snapshot(2),rows:[]});assert.throws(()=>send(db,snapshot()),/STALE_SNAPSHOT/);
 assert.equal(currentStockSnapshot(db,{storeId:"s",at:later}).snapshot.rows.length,0);
 assert.equal(currentStockSnapshot(db,{storeId:"s",at:"2026-12-15T10:05:00Z"}).ready,false);
 }finally{db.close();}
});
test("new not-ready snapshot suppresses the previous ready state",()=>{
 const db=fixture();try{
 send(db,snapshot());assert.equal(currentStockSnapshot(db,{storeId:"s",at:later}).ready,true);
 send(db,snapshot(2,false));assert.equal(currentStockSnapshot(db,{storeId:"s",at:later}).ready,false);
 }finally{db.close();}
});

test("source high-water survives not-ready snapshots",()=>{
 const db=fixture();try{
 const one=snapshot();one.feed.throughSequence=100;send(db,one);
 const two={...snapshot(2),feed:{ready:false,reason:"offline",validUntil:null},validUntil:null,publicationReady:false};send(db,two);
 const three=snapshot(3);three.feed.throughSequence=90;assert.throws(()=>send(db,three),/SOURCE_SEQUENCE_REGRESSION/);
 }finally{db.close();}
});

test("snapshot payload compaction keeps ten recent bodies and all digests",()=>{
 const db=fixture();try{
 for(let i=1;i<=12;i++)send(db,snapshot(i));
 assert.equal(db.prepare("SELECT COUNT(*) n FROM central_snapshots").get().n,12);
 assert.equal(db.prepare("SELECT COUNT(snapshot_json) n FROM central_snapshots").get().n,10);
 assert.equal(currentStockSnapshot(db,{storeId:"s",at:later}).snapshot.revision,12);
 assert.throws(()=>db.exec("UPDATE central_snapshots SET snapshot_json=NULL WHERE revision=12"),/immutable/);
 }finally{db.close();}
});
test("same campaign identity cannot be attached to multiple lots",()=>{
 const db=fixture();try{
 const s=snapshot();s.rows[0].offer={campaignId:"same",percent:30,priceCents:140,basePriceCents:200};
 s.rows.push({...s.rows[0],lotId:"other"});
 assert.throws(()=>send(db,s),/DUPLICATE_CAMPAIGN/);
 }finally{db.close();}
});
