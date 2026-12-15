import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { dailyTasks,acknowledgeTask } from "../packages/storage/task-service.mjs";
import { holdOperation } from "../packages/storage/hold-service.mjs";
test("daily tasks reflect real conditions and acknowledgement does not remove safety warning",()=>{
 const db=new DatabaseSync(":memory:");try{
 loadSchema(db);
 db.exec(`INSERT INTO stores(id,name) VALUES('s','Store'),('x','Other');
 INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200);
 INSERT INTO staff(id,role) VALUES('w','warehouse'),('m','manager');
 INSERT INTO staff_stores VALUES('w','s'),('m','s');
 INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES('l','s','p','A','USE','2026-12-16');
 INSERT INTO stock_events(id,lot_id,kind,delta) VALUES('e','l','RECEIPT',12);`);
 const req={actorId:"w",storeId:"s",at:"2026-12-15T08:00:00Z"};
 holdOperation(db,{id:"h",actorId:"w",lotId:"l",kind:"hold",quantity:2,reasonCode:"damage",expectedVersion:2,at:req.at});
 const first=dailyTasks(db,req);assert.equal(first.tasks.find(t=>t.kind==="review_hold").quantity,2);
 assert.equal(first.tasks.find(t=>t.kind==="expiry_check").quantity,10);
 const ack={...req,taskKey:"review_hold:l",revision:first.tasks.find(t=>t.key==="review_hold:l").revision};
 acknowledgeTask(db,ack);assert.equal(acknowledgeTask(db,ack).replayed,true);
 assert.equal(dailyTasks(db,req).tasks.find(t=>t.key===ack.taskKey).acknowledged,true);
 holdOperation(db,{id:"h2",actorId:"w",lotId:"l",kind:"hold",quantity:1,reasonCode:"damage",expectedVersion:3,at:req.at});
 assert.equal(dailyTasks(db,req).tasks.find(t=>t.key===ack.taskKey).acknowledged,false);
 assert.throws(()=>acknowledgeTask(db,ack),/TASK_NOT_CURRENT/);
 assert.throws(()=>dailyTasks(db,{...req,storeId:"x"}),/FORBIDDEN/);
 const tomorrow=dailyTasks(db,{...req,at:"2026-12-17T08:00:00Z"});
 assert.equal(tomorrow.tasks.find(t=>t.kind==="date_review").quantity,9);
 assert.equal(tomorrow.tasks.some(t=>t.kind==="putaway"),false);
 assert.equal(tomorrow.tasks.find(t=>t.kind==="review_hold").acknowledged,false);
 }finally{db.close();}
});
