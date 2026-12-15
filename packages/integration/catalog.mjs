// Import boundary: normalize external data; never write source systems.
// Importgrenze: Fremddaten prüfen, Quellsystem unverändert lassen.
import { catalogCode } from "../domain/barcode.mjs";
const aliases={
 externalId:["artikelnummer","artikelnr","artikel nr","product id","product_id","sku","ürün kodu","urun kodu","stok kodu","id"],
 barcode:["ean","gtin","barcode","strichcode","barkod","ean13"],
 name:["artikel","artikelname","bezeichnung","produktname","product name","product_name","name","ürün adı","urun adi","ürün"],
 price:["verkaufspreis","bruttopreis","preis","price","fiyat","satış fiyatı","satis fiyati"]
};
const norm=s=>String(s).trim().normalize("NFKC").toLocaleLowerCase("de-DE");
export function parseCsv(raw){
 const s=String(raw).replace(/^\uFEFF/,"");if(s.length>65536)throw Error("size");
 const first=s.split(/\r?\n/,1)[0];let quoted=false;const counts={";":0,",":0,"\t":0};
 for(let i=0;i<first.length;i++){const c=first[i];if(c==='"'){if(quoted&&first[i+1]==='"'){i++;continue;}quoted=!quoted;}else if(!quoted&&Object.hasOwn(counts,c))counts[c]++;}
 const sep=Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0];if(!counts[sep])throw Error("delimiter");
 const rows=[];let row=[],field="",inQuotes=false,closed=false;
 function cell(){row.push(field);field="";closed=false;}
 function line(){cell();if(row.some(v=>v.trim()))rows.push(row);row=[];if(rows.length>251)throw Error("limit");}
 for(let i=0;i<s.length;i++){const c=s[i];if(inQuotes){if(c==='"'){if(s[i+1]==='"'){field+='"';i++;}else{inQuotes=false;closed=true;}}else field+=c;continue;}
 if(c===sep){cell();continue;}if(c==="\n"||c==="\r"){if(c==="\r"&&s[i+1]==="\n")i++;line();continue;}
 if(closed)throw Error("quotes");if(c==='"'){if(field.length)throw Error("quotes");inQuotes=true;}else field+=c;}
 if(inQuotes)throw Error("quotes");if(field||row.length||closed)line();if(rows.length<2)throw Error("empty");
 const [headers,...records]=rows;if(headers.some(h=>!h.trim())||new Set(headers.map(norm)).size!==headers.length)throw Error("headers");
 return {headers,records};
}
export function detectMapping(headers){return Object.fromEntries(Object.entries(aliases).map(([key,values])=>[key,headers.find(h=>values.includes(norm(h)))||""]));}
export function parsePrice(raw){let s=String(raw).trim().replace(/\s*€$/,"");if(!/^\d{1,7}([.,]\d{1,2})?$/.test(s))return null;const [whole,decimal=""]=s.replace(",",".").split(".");return Number(whole)*100+Number(decimal.padEnd(2,"0"));}
export function previewCatalog(raw,overrides={}){
 const {headers,records}=parseCsv(raw);const mapping=detectMapping(headers);for(const key of Object.keys(mapping))if(overrides[key])mapping[key]=overrides[key].trim();
 const missing=Object.keys(mapping).filter(k=>!headers.includes(mapping[k]));if(missing.length||new Set(Object.values(mapping)).size!==4)return {headers,mapping,missing,rows:[],accepted:0,rejected:0,unmapped:true};
 const idx=Object.fromEntries(Object.entries(mapping).map(([k,v])=>[k,headers.indexOf(v)]));
 const seenIds=new Set(),seenBarcodes=new Set();const rows=records.map((r,i)=>{
 const errors=[];const entry=Object.fromEntries(Object.entries(idx).map(([k,n])=>[k,String(r[n]??"").trim()]));
 if(r.length!==headers.length)errors.push("columns");
 if(!entry.externalId||entry.externalId.length>80)errors.push("id");const barcode=catalogCode(entry.barcode);if(!barcode)errors.push("barcode");
 if(!entry.name||entry.name.length>200)errors.push("name");const priceCents=parsePrice(entry.price);if(priceCents===null)errors.push("price");
 if(seenIds.has(entry.externalId)||barcode&&seenBarcodes.has(barcode.key))errors.push("duplicate");
 if(entry.externalId)seenIds.add(entry.externalId);if(barcode)seenBarcodes.add(barcode.key);
 return {...entry,barcodeKind:barcode?.kind??null,barcodeKey:barcode?.key??null,priceCents,line:i+2,errors};
 });
 return {headers,mapping,missing:[],rows,accepted:rows.filter(r=>!r.errors.length).length,rejected:rows.filter(r=>r.errors.length).length,unmapped:false};
}
