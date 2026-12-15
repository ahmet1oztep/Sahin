// Trusted central catalog administration; public readers cannot call these mutations.
import { gtinKey } from "../domain/barcode.mjs";
import { transaction } from "./db-helpers.mjs";
const idOk=x=>typeof x==="string"&&/^[A-Za-z0-9._-]{1,100}$/.test(x);
// Only curated raster assets under a fixed local path. Never fetch arbitrary remote URLs.
const imageOk=x=>x===null||typeof x==="string"&&/^\/images\/products\/[A-Za-z0-9_-]{1,100}\.(png|jpg|jpeg|webp)$/.test(x);
export function saveCentralProduct(db,{id,gtin=null,imagePath=null,active=true}){
 return transaction(db,()=>{
  const key=gtin===null?null:gtinKey(gtin);
  if(!idOk(id)||gtin!==null&&!key||!imageOk(imagePath)||typeof active!=="boolean")throw Error("INVALID_CATALOG_PRODUCT");
  const previous=db.prepare("SELECT * FROM central_products WHERE id=?").get(id);
  if(previous&&previous.gtin_key!==key)throw Error("IMMUTABLE_CATALOG_IDENTITY");
  db.prepare("INSERT INTO central_products VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET image_path=excluded.image_path,active=excluded.active").run(id,key,imagePath,active?1:0);
  return {id};
 });
}
export function linkInternalProduct(db,{storeId,localProductId,internalCode,centralProductId}){
 return transaction(db,()=>{
  if(!idOk(localProductId)||!idOk(internalCode))throw Error("INVALID_PRODUCT_LINK");
  const p=db.prepare("SELECT id FROM central_products WHERE id=? AND gtin_key IS NULL AND active=1").get(centralProductId);
  if(!p)throw Error("INTERNAL_CATALOG_PRODUCT_REQUIRED");
  const old=db.prepare("SELECT * FROM central_product_links WHERE store_id=? AND local_product_id=?").get(storeId,localProductId);
  if(old&&(old.internal_code!==internalCode||old.central_product_id!==centralProductId))throw Error("PRODUCT_LINK_CONFLICT");
  db.prepare("INSERT INTO central_product_links VALUES(?,?,?,?) ON CONFLICT DO NOTHING").run(storeId,localProductId,internalCode,centralProductId);
  return {linked:true};
 });
}
export function catalogImage(db,storeId,row){
 let p=null;
 if(row.gtin!==null){
  const key=gtinKey(row.gtin);
  if(key)p=db.prepare("SELECT * FROM central_products WHERE gtin_key=? AND active=1").get(key);
 }else if(row.internalCode!==null){
  p=db.prepare("SELECT p.* FROM central_product_links l JOIN central_products p ON p.id=l.central_product_id WHERE l.store_id=? AND l.local_product_id=? AND l.internal_code=? AND p.active=1 AND p.gtin_key IS NULL").get(storeId,row.productId,row.internalCode);
 }
 return {catalogProductId:p?.id??null,imagePath:p&&imageOk(p.image_path)?p.image_path:null};
}
