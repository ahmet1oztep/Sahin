// Excel-exported CSV or TSV / İrsaliye aktarımı / Lieferschein-Import.
import { parseCsv } from "./catalog.mjs";
import { catalogCode } from "../domain/barcode.mjs";
const normalize=s=>s.trim().normalize("NFKC").toLocaleLowerCase("de-DE");
const aliases={code:["ean","gtin","barcode","strichcode","barkod","artikelnummer","artikelnr","sku","ürün kodu","urun kodu","product id","product_id"],unit:["einheit","mengeneinheit","unit","birim"],quantity:["menge","anzahl","stück","stueck","quantity","qty","adet","miktar"]};
export function previewReceiptCsv(raw,products,options={}){
 const {headers,records}=parseCsv(raw);
 const candidates=Object.fromEntries(Object.entries(aliases).map(([k,a])=>[k,headers.filter(h=>a.includes(normalize(h)))]));
 const mapping=Object.fromEntries(Object.entries(candidates).map(([k,a])=>[k,options.mapping?.[k]??(a.length===1?a[0]:"")]));
 const ambiguous=Object.keys(candidates).filter(k=>candidates[k].length>1&&!options.mapping?.[k]);
 const codeKind=options.codeKind??(mapping.code&&["ean","gtin","barcode","strichcode","barkod"].includes(normalize(mapping.code))?"barcode":"internal");
 if(!["barcode","internal","productId"].includes(codeKind))throw Error("INVALID_CODE_KIND");
 if(ambiguous.length||!headers.includes(mapping.code)||!headers.includes(mapping.quantity)||mapping.unit&&!headers.includes(mapping.unit)||new Set(Object.values(mapping).filter(Boolean)).size!==Object.values(mapping).filter(Boolean).length)return {mapping,codeKind,rows:[],ambiguous,unmapped:true,canImport:false};
 const lookup=new Map();
 for(const p of products){
  const key=codeKind==="productId"?p.id:codeKind==="internal"?p.internalCode:catalogCode(p.gtin??"","gtin")?.key;
  if(key==null)continue;
  if(!lookup.has(key))lookup.set(key,[]);
  lookup.get(key).push(p);
 }
 const codeIndex=headers.indexOf(mapping.code),qtyIndex=headers.indexOf(mapping.quantity),unitIndex=headers.indexOf(mapping.unit);
 const rows=records.map((r,i)=>{
  const code=(r[codeIndex]??"").trim(),rawQty=(r[qtyIndex]??"").trim();
  const sourceQuantity=/^\d+$/.test(rawQty)?Number(rawQty):null;
  const unit=unitIndex>=0?normalize(r[unitIndex]??""):options.confirmedUnit==="each"?"each":"";
  const key=codeKind==="barcode"?catalogCode(code,"gtin")?.key:code;
  const matches=lookup.get(key)??[],errors=[];
  if(r.length!==headers.length)errors.push("columns");
  let quantity=sourceQuantity;
  if(!Number.isSafeInteger(sourceQuantity)||sourceQuantity<=0)errors.push("quantity");
  if(["each","stk","stk.","stück","stueck","adet","pcs"].includes(unit)){}
  else if(["case","karton","koli","ctn"].includes(unit)){
   const size=matches[0]?.unitsPerCase;
   if(!Number.isSafeInteger(size)||size<=0)errors.push("case_profile_required");
   else if(Number.isSafeInteger(sourceQuantity)&&sourceQuantity>0){quantity=sourceQuantity*size;if(!Number.isSafeInteger(quantity))errors.push("quantity");}
  }else errors.push(unit?"unsupported_unit":"unit_confirmation_required");
  if(!code||matches.length!==1)errors.push(matches.length>1?"ambiguous_product":"unknown_product");
  if(matches.length===1&&matches[0].profileReady!==true)errors.push("profile_required");
  return {row:i+2,code,quantity,sourceQuantity,unit,unitsPerCase:matches[0]?.unitsPerCase??null,profile:matches[0]?.profile??null,productId:matches.length===1?matches[0].id:null,errors};
 });
 return {mapping,codeKind,rows,unmapped:false,canImport:rows.length>0&&rows.every(r=>!r.errors.length)};
}
