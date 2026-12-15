// Synthetic, repeatable scale measurements. No customer data or timing-based pass claims.
// Run separately with: node --test tests/performance.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { performance } from "node:perf_hooks";
import { DatabaseSync } from "node:sqlite";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { readStockModel } from "../packages/storage/stock-read-model.mjs";
import { dailyTasks } from "../packages/storage/task-service.mjs";
import { renderApp } from "../apps/runtime/ui/staff-view.mjs";
import { prepareDueExpiryCampaigns } from "../packages/storage/expiry-campaign-service.mjs";
import { recordPosCheckpoint } from "../packages/storage/pos-integrity.mjs";
import { pageSlice } from "../apps/runtime/ui/pagination.mjs";
import { stockTargetIndex,taskStockTarget } from "../apps/runtime/ui/stock-focus.mjs";

const at="2026-12-15T10:00:00Z",asOf="2026-12-15",storeId="s";
function fixture(){
 const db=new DatabaseSync(":memory:");loadSchema(db);
 db.exec("INSERT INTO stores(id,name) VALUES('s','Synthetic'); INSERT INTO staff(id,role) VALUES('m','manager'),('w','warehouse'),('c','cashier'); INSERT INTO staff_stores VALUES('m','s'),('w','s'),('c','s');");
 return db;
}
function grow(db,from,to,{dated=false}={}){
 const product=db.prepare("INSERT INTO products(id,internal_code,name_de,name_tr,price_cents) VALUES(?,?,?,?,200)");
 const lot=db.prepare("INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES(?,'s',?,'A',?,?)");
 const event=db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta,created_at) VALUES(?,?,'RECEIPT',10,?)");
 db.exec("BEGIN");
 try{
  for(let i=from;i<to;i++){
   const key=String(i).padStart(6,"0");
   product.run("p"+key,"I"+key,"Artikel "+key,"Ürün "+key);
   lot.run("l"+key,"p"+key,dated?"USE":"NONE",dated?"2026-12-17":null);
   event.run("e"+key,"l"+key,at);
  }
  db.exec("COMMIT");
 }catch(error){db.exec("ROLLBACK");throw error;}
}
function timed(fn){const start=performance.now();const result=fn();return {result,ms:Math.round(performance.now()-start)};}
function instrument(db){
 let prepares=0,stockReads=0;
 const wrapped=new Proxy(db,{get(target,key){
  if(key==="prepare")return sql=>{prepares++;if(sql.startsWith("WITH loc AS"))stockReads++;return target.prepare(sql);};
  const value=target[key];return typeof value==="function"?value.bind(target):value;
 }});
 return {db:wrapped,get prepares(){return prepares;},get stockReads(){return stockReads;}};
}
test("stock and task screens stay bounded at 10k, 50k and 100k synthetic products",t=>{
 const db=fixture();
 try{
  let count=0;
  const actor={id:"w",role:"warehouse",active:true,storeIds:["s"],allStores:false};
  for(const size of [10000,50000,100000]){
   const seed=timed(()=>grow(db,count,size));count=size;
   const stock=timed(()=>readStockModel(db,{storeId,asOf,at}));
   assert.equal(stock.result.rows.length,size);
   assert.equal(stock.result.rows.reduce((n,r)=>n+r.physical,0),size*10);
   const task=timed(()=>dailyTasks(db,{actorId:"w",storeId,at}));
   assert.equal(task.result.tasks.length,size);
   const indexed=timed(()=>{const index=stockTargetIndex(stock.result.rows);for(const item of task.result.tasks)assert.ok(taskStockTarget(item,index).row);});
   const page=timed(()=>renderApp(db,{actor,storeId,at,lang:"tr",screen:"count",q:"",page:2}));
   assert.equal((page.result.match(/<tbody>/g)||[]).length,1);
   assert.equal((page.result.match(/<tr>/g)||[]).length,101);
   assert.doesNotMatch(page.result,/name="action" value="count.record"/);
   assert.match(page.result,new RegExp("2 / "+size/100+" · "+size));
   const last=pageSlice(stock.result.rows,Number.MAX_SAFE_INTEGER);
   assert.equal(last.page,size/100);assert.equal(last.rows.length,100);
   t.diagnostic("SAHIN_PERF "+JSON.stringify({products:size,seedMs:seed.ms,stockMs:stock.ms,tasksMs:task.ms,indexedLookupMs:indexed.ms,pageMs:page.ms,pageBytes:Buffer.byteLength(page.result),rssMiB:Math.round(process.memoryUsage().rss/1048576)}));
  }
 }finally{db.close();}
});
test("campaign batches use one stock projection and rotate through all 205 candidates",t=>{
 const db=fixture();
 try{
  grow(db,0,205,{dated:true});
  db.exec("INSERT INTO pos_sources VALUES('s','pos','shelf_and_unallocated',1)");
  recordPosCheckpoint(db,{actorId:"c",storeId,sourceId:"pos",id:"checkpoint",throughSequence:0,at});
  let cursor=null;
  for(const expected of [100,100,5]){
   const proxy=instrument(db);
   const batch=timed(()=>prepareDueExpiryCampaigns(proxy.db,{actorId:"m",storeId,at},{afterLot:cursor}));
   assert.equal(batch.result.prepared,expected);
   assert.equal(batch.result.inspected,expected);
   assert.equal(proxy.stockReads,1);
   cursor=batch.result.nextCursor;
   t.diagnostic("SAHIN_CAMPAIGN_BATCH "+JSON.stringify({candidates:expected,ms:batch.ms,stockReads:proxy.stockReads,statements:proxy.prepares}));
  }
  assert.equal(cursor,null);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM campaigns WHERE status='pending'").get().n,205);
  const same=prepareDueExpiryCampaigns(db,{actorId:"m",storeId,at});
  assert.equal(same.prepared,0);assert.equal(same.inspected,100);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM campaign_price_confirmations").get().n,0);
 }finally{db.close();}
});
test("replenishment uses a constant number of queries and preserves separate shelf targets",()=>{
 const db=fixture();
 try{
  grow(db,0,100);
  db.exec("INSERT INTO store_locations(store_id,code,kind) VALUES('s','W','warehouse'),('s','A','shelf'),('s','B','shelf');");
  const target=db.prepare("INSERT INTO shelf_targets VALUES('s',?,?,2,5)");
  const location=db.prepare("INSERT INTO lot_locations VALUES(?,?,?)");
  target.run("A","p000000");target.run("B","p000000");
  location.run("l000000","W",7);location.run("l000000","A",2);
  let measured=instrument(db);
  let result=dailyTasks(measured.db,{actorId:"w",storeId,at}).tasks;
  assert.equal(result.filter(x=>x.kind==="replenish").length,1);
  assert.equal(result.find(x=>x.kind==="replenish").location,"B");
  assert.equal(result.find(x=>x.kind==="replenish").quantity,5);
  const before=measured.prepares;
  for(let i=1;i<100;i++)target.run("B","p"+String(i).padStart(6,"0"));
  measured=instrument(db);dailyTasks(measured.db,{actorId:"w",storeId,at});
  assert.equal(measured.prepares,before);
 }finally{db.close();}
});
