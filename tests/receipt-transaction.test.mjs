import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { approveReceiptLine, postReceiptLine } from "../packages/storage/receipt-service.mjs";

function fixture(){
 const db=new DatabaseSync(":memory:");
 for(const f of ["schema.sql","management-schema.sql","governance-schema.sql","warehouse-schema.sql"])db.exec(readFileSync(new URL("../packages/storage/"+f,import.meta.url),"utf8"));
 db.exec(`INSERT INTO stores(id,name) VALUES('s','Store'),('other','Other');
 INSERT INTO products(id,gtin,name_de,name_tr,price_cents) VALUES('p','4006381333931','Milch','Süt',200);
 INSERT INTO suppliers VALUES('sup','Supplier');
 INSERT INTO staff(id,role) VALUES('w','warehouse'),('m','manager'),('x','warehouse');
 INSERT INTO staff_stores VALUES('w','s'),('m','s'),('x','other');
 INSERT INTO receipts VALUES('r','s','sup','D1','draft',1);
 INSERT INTO receipt_lines(id,receipt_id,product_id,expected_qty,status) VALUES('l','r','p',12,'draft');`);
 db.prepare("INSERT INTO receipt_expectations VALUES(?,?,?)").run("l",1,JSON.stringify({dateKind:"USE",lastCostCents:100}));
 const request={actorId:"w",receiptId:"r",lineId:"l",receiptVersion:1,lineVersion:1,at:"2026-12-15T08:00:00Z",observed:{barcode:"4006381333931",unit:"each",quantity:12,batchCode:"A",expiryDate:"2026-12-22",dateConfirmed:true,netCostCents:100}};
 return {db,request};
}
const count=(db,t)=>db.prepare("SELECT COUNT(*) AS n FROM "+t).get().n;
test("stock, receipt, audit and outbox post once; changed replay refused",()=>{
 const {db,request}=fixture();try{
  assert.throws(()=>postReceiptLine(db,{...request,actorId:"x"}),/FORBIDDEN/);
  assert.equal(postReceiptLine(db,request).status,"posted");
  assert.equal(postReceiptLine(db,request).replayed,true);
  assert.throws(()=>postReceiptLine(db,{...request,observed:{...request.observed,quantity:13}}),/IDEMPOTENCY_CONFLICT/);
  assert.equal(db.prepare("SELECT qty FROM lots").get().qty,12);
  for(const t of ["stock_events","audit_events","integration_outbox","receipt_postings"])assert.equal(count(db,t),1);
 }finally{db.close();}
});
test("failure during outbox insert rolls back the entire receipt",()=>{
 const {db,request}=fixture();try{
  db.exec("CREATE TRIGGER fail_outbox BEFORE INSERT ON integration_outbox BEGIN SELECT RAISE(ABORT,'test failure'); END;");
  assert.throws(()=>postReceiptLine(db,request),/test failure/);
  for(const t of ["stock_events","lots","audit_events","integration_outbox","receipt_postings"])assert.equal(count(db,t),0);
  assert.equal(db.prepare("SELECT status FROM receipt_lines").get().status,"draft");
  db.exec("DROP TRIGGER fail_outbox");
  assert.equal(postReceiptLine(db,request).status,"posted");
 }finally{db.close();}
});
test("manager approval loaded from stored state; counted quantity posted",()=>{
 const {db,request}=fixture();try{
  const r={...request,observed:{...request.observed,countedUnits:10}};
  assert.equal(postReceiptLine(db,r).status,"awaiting_approval");
  assert.throws(()=>approveReceiptLine(db,r),/FORBIDDEN/);
  const a=approveReceiptLine(db,{...r,actorId:"m"});
  assert.throws(()=>postReceiptLine(db,{...r,approvalId:a.approvalId,observed:{...r.observed,countedUnits:9}}),/APPROVAL_MISMATCH/);
  assert.equal(postReceiptLine(db,{...r,approvalId:a.approvalId}).status,"posted");
  assert.equal(db.prepare("SELECT qty FROM lots").get().qty,10);
 }finally{db.close();}
});
