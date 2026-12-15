import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { loadCentralSchema } from "../packages/storage/central-snapshot-service.mjs";
import { saveCentralProduct,linkInternalProduct,catalogImage } from "../packages/storage/central-catalog.mjs";
test("exact canonical GTIN and explicit scoped internal code only; no name matching",()=>{
 const db=new DatabaseSync(":memory:");try{
 loadCentralSchema(db);db.exec("INSERT INTO central_stores(id,timezone) VALUES('s','Europe/Berlin'),('x','Europe/Berlin')");
 saveCentralProduct(db,{id:"milk",gtin:"4006381333931",imagePath:"/images/products/milk.webp"});
 const row={gtin:"04006381333931",internalCode:"001",productId:"local",nameDe:"Milch"};
 assert.equal(catalogImage(db,"s",row).imagePath,"/images/products/milk.webp");
 assert.equal(catalogImage(db,"s",{...row,gtin:"4006381333932"}).imagePath,null);
 assert.throws(()=>saveCentralProduct(db,{id:"bad",imagePath:"https://other.test/evil.svg"}),/INVALID_CATALOG_PRODUCT/);
 saveCentralProduct(db,{id:"bread",imagePath:"/images/products/bread.jpg"});
 linkInternalProduct(db,{storeId:"s",localProductId:"b",internalCode:"0002",centralProductId:"bread"});
 const bread={productId:"b",gtin:null,internalCode:"0002"};
 assert.equal(catalogImage(db,"s",bread).imagePath,"/images/products/bread.jpg");
 assert.equal(catalogImage(db,"x",bread).imagePath,null);
 assert.equal(catalogImage(db,"s",{...bread,internalCode:"2"}).imagePath,null);
 saveCentralProduct(db,{id:"bread",active:false});
 assert.equal(catalogImage(db,"s",bread).imagePath,null);
 }finally{db.close();}
});
