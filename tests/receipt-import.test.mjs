import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadSchema } from "../packages/storage/schema-loader.mjs";
import { previewReceiptImport,importReceiptCsv } from "../packages/storage/receipt-import-service.mjs";
import { receiptSummary } from "../packages/storage/receipt-drafts.mjs";
function fixture(){
 const db=new DatabaseSync(":memory:");loadSchema(db);
 db.exec(`INSERT INTO stores(id,name) VALUES('s','Store'),('x','Other');
 INSERT INTO products(id,gtin,internal_code,name_de,name_tr,price_cents) VALUES('p','4006381333931','0001','Milch','Süt',200);
 INSERT INTO receiving_profiles(product_id,date_kind) VALUES('p','USE');
 INSERT INTO suppliers VALUES('sup','Supplier');
 INSERT INTO staff(id,role) VALUES('w','warehouse');
 INSERT INTO staff_stores VALUES('w','s');`);
 return {db,r:{actorId:"w",storeId:"s",supplierId:"sup",externalRef:"D1",raw:"EAN;Menge\n04006381333931;12",at:"2026-12-15T08:00:00Z"}};
}
test("CSV preview and confirmed import create only a draft with source evidence",()=>{
 const {db,r}=fixture();try{
 const p=previewReceiptImport(db,r);assert.equal(p.canImport,true);
 assert.equal(db.prepare("SELECT count(*) n FROM receipts").get().n,0);
 assert.throws(()=>importReceiptCsv(db,{...r,token:p.token}),/CONFIRMATION_REQUIRED/);
 assert.throws(()=>importReceiptCsv(db,{...r,raw:r.raw.replace(";12",";13"),token:p.token,confirmed:true}),/IMPORT_REVIEW_REQUIRED/);
 const req={...r,token:p.token,confirmed:true};
 const result=importReceiptCsv(db,req);assert.equal(importReceiptCsv(db,req).replayed,true);
 assert.equal(receiptSummary(db,{actorId:"w",receiptId:result.receiptId}).expected,12);
 assert.equal(db.prepare("SELECT source_hash FROM receipt_import_evidence").get().source_hash,p.sourceHash);
 assert.equal(db.prepare("SELECT count(*) n FROM stock_events").get().n,0);
 }finally{db.close();}
});
test("internal SKU preserves leading zeros; unknown and fractional rows blocked",()=>{
 const {db,r}=fixture();try{
 const p=previewReceiptImport(db,{...r,raw:"Artikelnummer\tMenge\n0001\t3"});
 assert.equal(p.canImport,true);assert.equal(p.rows[0].productId,"p");
 const q=previewReceiptImport(db,{...r,raw:"Artikelnummer;Menge\n0001;1,5\n999;2"});
 assert.equal(q.canImport,false);assert.deepEqual(q.rows[0].errors,["quantity"]);assert.deepEqual(q.rows[1].errors,["unknown_product"]);
 assert.throws(()=>previewReceiptImport(db,{...r,storeId:"x"}),/FORBIDDEN/);
 }finally{db.close();}
});
