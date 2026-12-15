// Excel-exported CSV or TSV / İrsaliye aktarımı / Lieferschein-Import.
import { parseCsv } from "./catalog.mjs";
import { catalogCode } from "../domain/barcode.mjs";
const normalize=s=>s.trim().normalize("NFKC").toLocaleLowerCase("de-DE");
const aliases={code:["ean","gtin","barcode","strichcode","barkod","artikelnummer","artikelnr","sku","ürün kodu","urun kodu","product id","product_id"],quantity:["menge","anzahl","stück","stueck","quantity","qty","adet","miktar"]};
export function previewReceiptCsv(raw,products,options={}){
 const {headers,records}=parseCsv(raw);
 const mapping=Object.fromEntries(Object.entries(aliases).map(([k,a])=>[k,options.mapping?.[k]??headers.find(h=>a.includes(normalize(h)))??""]));
 const codeKind=options.codeKind??(mapping.code&&["ean","gtin","barcode","strichcode","barkod"].includes(normalize(mapping.code))?"barcode":"internal");
 if(!["barcode","internal","productId"].includes(codeKind))throw Error("INVALID_CODE_KIND");
 if(!headers.includes(mapping.code)||!headers.includes(mapping.quantity)||mapping.code===mapping.quantity)return {mapping,codeKind,rows:[],unmapped:true,canImport:false};
 const lookup=new Map();
 for(const p of products){
  const key=codeKind==="productId"?p.id:codeKind==="internal"?p.internalCode:catalogCode(p.gtin??"","gtin")?.key;
  if(key==null)continue;
  if(!lookup.has(key))lookup.set(key,[]);
  lookup.get(key).push(p);
 }
 const codeIndex=headers.indexOf(mapping.code),qtyIndex=headers.indexOf(mapping.quantity);
 const rows=records.map((r,i)=>{
  const code=(r[codeIndex]??"").trim(),rawQty=(r[qtyIndex]??"").trim();
  const quantity=/^\d+$/.test(rawQty)?Number(rawQty):null;
  const key=codeKind==="barcode"?catalogCode(code,"gtin")?.key:code;
  const matches=lookup.get(key)??[],errors=[];
  if(r.length!==headers.length)errors.push("columns");
  if(!Number.isSafeInteger(quantity)||quantity<=0)errors.push("quantity");
  if(!code||matches.length!==1)errors.push(matches.length>1?"ambiguous_product":"unknown_product");
  if(matches.length===1&&matches[0].profileReady!==true)errors.push("profile_required");
  return {row:i+2,code,quantity,productId:matches.length===1?matches[0].id:null,errors};
 });
 return {mapping,codeKind,rows,unmapped:false,canImport:rows.length>0&&rows.every(r=>!r.errors.length)};
}
