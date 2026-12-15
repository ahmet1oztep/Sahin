import {createHash,randomUUID} from "node:crypto";
import {parseCsv,detectMapping,parsePrice} from "../../packages/integration/catalog.mjs";
import {gtinKey} from "../../packages/domain/barcode.mjs";
import {requirePermission} from "../../packages/domain/permissions.mjs";
import {transaction} from "../../packages/storage/db-helpers.mjs";
import {adjustLocation} from "../../packages/storage/locations.mjs";
import {insertMaster} from "./setup.mjs";

export const catalogColumns={
 externalId:"Ürün kodu / Artikel-ID",barcode:"Barkod / Barcode",name:"Ürün adı / Artikelname",price:"Satış fiyatı / Verkaufspreis",
 cost:"Alış fiyatı / Einkaufspreis",vat:"KDV % / MwSt %",category:"Kategori / Kategorie",quantity:"Stok / Bestand",batch:"Parti / Charge",
 dateKind:"Tarih türü / Datumsart",expiry:"Son tarih / Datum",shelf:"Raf / Regal"
};
const aliases={
 externalId:["ürün kodu","artikel-id","sku","id"],barcode:["barkod","barcode","ean","gtin"],name:["ürün adı","artikelname","name"],
 price:["satış fiyatı","verkaufspreis","price"],cost:["alış fiyatı","einkaufspreis","cost"],vat:["kdv %","mwst %","vat"],
 category:["kategori","kategorie","category"],quantity:["stok","bestand","quantity","qty"],batch:["parti","charge","batch"],
 dateKind:["tarih türü","datumsart","datekind"],expiry:["son tarih","datum","expiry"],shelf:["raf","regal","shelf"]
};
const norm=value=>value.trim().normalize("NFKC").toLowerCase();
const optional=(raw,parse)=>raw===""?null:parse(raw);
const text=(value,max)=>value.length<=max&&!/[\x00-\x1f]/.test(value);
const dateOk=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
const digest=x=>createHash("sha256").update(JSON.stringify(x)).digest("hex");
export function previewCatalogImport(db,ctx,raw,overrides={}){
 requirePermission(ctx.actor,"settings.manage",ctx.storeId);
 let parsed;
 try{parsed=parseCsv(raw);}catch{throw Error("CATALOG_FORMAT");}
 const {headers,records}=parsed,auto=detectMapping(headers);
 const mapping=Object.fromEntries(Object.keys(catalogColumns).map(key=>[key,overrides[key]??headers.find(h=>aliases[key].includes(norm(h))||norm(h)===norm(catalogColumns[key]))??auto[key]??""]));
 const selected=Object.values(mapping).filter(Boolean);
 if(!["barcode","name","price"].every(k=>mapping[k])||new Set(selected).size!==selected.length||selected.some(h=>!headers.includes(h)))return {headers,mapping,rows:[],token:null};
 const byBarcode=db.prepare("SELECT p.id,p.gtin,p.name_de,p.name_tr,p.price_cents,r.date_kind,r.last_cost_cents,r.vat_basis_points FROM products p LEFT JOIN receiving_profiles r ON r.product_id=p.id WHERE p.gtin=?");
 const byId=db.prepare("SELECT id,gtin FROM products WHERE id=?");
 const shelf=db.prepare("SELECT code FROM store_locations WHERE store_id=? AND code=? AND kind='shelf' AND active=1");
 const existingLot=db.prepare("SELECT 1 FROM lots WHERE store_id=? AND product_id=?");
 const seen=new Set(),seenIds=new Set();
 const rows=records.map((row,index)=>{
  const pick=k=>String(row[headers.indexOf(mapping[k])]??"").trim();
  const barcode=pick("barcode"),gtin=gtinKey(barcode),current=gtin?byBarcode.get(gtin):undefined;
  const id=pick("externalId")||current?.id||(gtin?"gtin-"+gtin:""),name=pick("name"),category=pick("category"),price=parsePrice(pick("price"));
  const cost=optional(pick("cost"),parsePrice),vat=optional(pick("vat"),parsePrice),stock=pick("quantity"),quantity=stock?(/^\d{1,7}$/.test(stock)?Number(stock):null):0;
  const batch=pick("batch"),expiry=pick("expiry"),dateKind=(pick("dateKind")||current?.date_kind||(quantity?"NONE":"UNKNOWN")).toUpperCase(),location=pick("shelf");
  const errors=[];
  if(row.length!==headers.length)errors.push("columns");
  if(!gtin||seen.has(gtin))errors.push("barcode");
  if(!/^[A-Za-z0-9_-]{1,64}$/.test(id)||seenIds.has(id)||(current?current.id!==id:!!byId.get(id)))errors.push("product_id");
  if(!name||!text(name,200)||!text(category,100))errors.push("name_or_category");
  if(price===null||pick("cost")&&cost===null||pick("vat")&&(vat===null||vat>10000))errors.push("price_or_tax");
  if(quantity===null||quantity>0&&(!batch||!text(batch,80)||!location||!shelf.get(ctx.storeId,location)||existingLot.get(ctx.storeId,id)))errors.push("opening_stock");
  if(!["NONE","UNKNOWN","MHD","USE"].includes(dateKind)||quantity>0&&(["MHD","USE"].includes(dateKind)?!dateOk(expiry):!!expiry)||quantity===0&&(batch||expiry||location)||current&&current.date_kind!==dateKind)errors.push("batch_date");
  if(gtin)seen.add(gtin);if(id)seenIds.add(id);
  return {line:index+2,barcode,gtin,id,name,category,price,cost,vat,quantity,batch,expiry,dateKind,location,current,errors};
 });
 return {headers,mapping,rows,token:rows.length&&rows.every(r=>!r.errors.length)?digest([ctx.storeId,mapping,rows]):null};
}
export function applyCatalogImport(db,ctx,raw,mapping,token){
 return transaction(db,()=>{
  const preview=previewCatalogImport(db,ctx,raw,mapping);
  if(!preview.token||preview.token!==token)throw Error("CATALOG_CHANGED");
  db.exec("CREATE TABLE IF NOT EXISTS catalog_categories(product_id TEXT PRIMARY KEY REFERENCES products(id),name TEXT NOT NULL)");
  const update=db.prepare("UPDATE products SET name_de=?,name_tr=?,price_cents=? WHERE id=?");
  const profile=db.prepare("UPDATE receiving_profiles SET last_cost_cents=COALESCE(?,last_cost_cents),vat_basis_points=COALESCE(?,vat_basis_points) WHERE product_id=?");
  const category=db.prepare("INSERT INTO catalog_categories VALUES(?,?) ON CONFLICT(product_id) DO UPDATE SET name=excluded.name");
  const lot=db.prepare("INSERT INTO lots(id,store_id,product_id,lot_code,date_kind,expiry_date) VALUES(?,?,?,?,?,?)");
  const movement=db.prepare("INSERT INTO stock_events(id,lot_id,kind,delta,created_at) VALUES(?,?,'RECEIPT',?,?)");
  let added=0,updated=0,opening=0;
  for(const row of preview.rows){
   if(row.current){
    update.run(row.name,row.name,row.price,row.id);profile.run(row.cost,row.vat,row.id);updated++;
   }else{
    insertMaster(db,ctx.storeId,{products:[{id:row.id,gtin:row.gtin,nameDe:row.name,nameTr:row.name,priceCents:row.price,dateKind:row.dateKind,netCostCents:row.cost,vatBasisPoints:row.vat}]});
    added++;
   }
   if(row.category)category.run(row.id,row.category);
   if(row.quantity>0){
    const lotId=randomUUID();
    lot.run(lotId,ctx.storeId,row.id,row.batch,row.dateKind,row.expiry||null);
    movement.run(randomUUID(),lotId,row.quantity,ctx.at);
    adjustLocation(db,lotId,row.location,row.quantity);
    opening++;
   }
  }
  db.prepare("INSERT INTO audit_events(id,actor_id,store_id,action,target_type,target_id,at_utc,after_json) VALUES(?,?,?,?,?,?,?,?)").run(randomUUID(),ctx.actor.id,ctx.storeId,"settings.manage","catalog",ctx.storeId,ctx.at,JSON.stringify({operation:"bulk_import",added,updated,opening,token}));
  return {status:"catalog_saved",catalogSummary:{added,updated,opening,skipped:0}};
 });
}
