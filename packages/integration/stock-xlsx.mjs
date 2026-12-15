// Minimal deterministic, macro-free OOXML workbook. Text is inline string, never a formula.
import { deflateRawSync } from "node:zlib";
const table=Uint32Array.from({length:256},(_,i)=>{let n=i;for(let j=0;j<8;j++)n=n&1?0xedb88320^(n>>>1):n>>>1;return n>>>0;});
function crc(buf){let n=0xffffffff;for(const b of buf)n=table[(n^b)&255]^(n>>>8);return (n^0xffffffff)>>>0;}
function zip(entries){
 const chunks=[],directory=[];let offset=0;
 for(const [name,xml] of entries){
  const filename=Buffer.from(name),data=Buffer.from(xml),compressed=deflateRawSync(data),checksum=crc(data);
  const h=Buffer.alloc(30);h.writeUInt32LE(0x04034b50);h.writeUInt16LE(20,4);h.writeUInt16LE(8,8);h.writeUInt16LE(33,12);h.writeUInt32LE(checksum,14);h.writeUInt32LE(compressed.length,18);h.writeUInt32LE(data.length,22);h.writeUInt16LE(filename.length,26);
  chunks.push(h,filename,compressed);
  const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(8,10);c.writeUInt16LE(33,14);c.writeUInt32LE(checksum,16);c.writeUInt32LE(compressed.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(filename.length,28);c.writeUInt32LE(offset,42);directory.push(c,filename);
  offset+=h.length+filename.length+compressed.length;
 }
 const d=Buffer.concat(directory),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50);e.writeUInt16LE(entries.length,8);e.writeUInt16LE(entries.length,10);e.writeUInt32LE(d.length,12);e.writeUInt32LE(offset,16);return Buffer.concat([...chunks,d,e]);
}
const escape=v=>String(v??"").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,"\ufffd").replace(/[&<>"']/g,x=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&apos;"}[x]));
const col=n=>{let s="";for(n++;n;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;return s;};
const fields=["lotId","productId","gtin","internalCode","nameDe","nameTr","priceCents","batchCode","dateKind","expiryDate","physical","held","available","blocked","review","version","batchVerified","shelfAvailable","checkoutAvailable","offerEligible"];
const meta=["storeId","businessDate","capturedAt","revision","publicationReady","pendingPosReviews","validUntil"];
function sheet(rows){return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><sheetData>'+rows.map((row,i)=>'<row r="'+(i+1)+'">'+row.map((v,j)=>{const r=col(j)+(i+1);return typeof v==="number"&&Number.isFinite(v)?'<c r="'+r+'"><v>'+v+'</v></c>':'<c r="'+r+'" t="inlineStr"><is><t xml:space="preserve">'+escape(v)+'</t></is></c>';}).join("")+'</row>').join("")+'</sheetData></worksheet>';}
export function stockWorkbook(s){
 if(!Array.isArray(s.rows)||s.rows.length>50000)throw Error("WORKBOOK_ROW_LIMIT");
 const headers=[...fields,"campaignId","discountPercent","discountPriceCents"],rows=[headers,...s.rows.map(r=>[...fields.map(k=>r[k]),r.offer?.campaignId,r.offer?.percent,r.offer?.priceCents])];
 return workbook(rows,[["Key","Value"],...meta.map(k=>[k,s[k]])],"Stock");
}
export function workbook(rows,metadata=[],sheetName="Products"){
 return zip([
 ["[Content_Types].xml",'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>'],
 ["_rels/.rels",'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'],
 ["xl/workbook.xml",'<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="'+escape(sheetName)+'" sheetId="1" r:id="rId1"/><sheet name="Metadata" sheetId="2" r:id="rId2"/></sheets></workbook>'],
 ["xl/_rels/workbook.xml.rels",'<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/></Relationships>'],
 ["xl/worksheets/sheet1.xml",sheet(rows)],["xl/worksheets/sheet2.xml",sheet(metadata)]
 ]);
}
