// Excel uploads are converted locally. The normal server-side CSV review still validates every value.
export const catalogFileScript = String.raw`
(() => {
 const input=document.querySelector("[data-catalog-file]");
 if(!input)return;
 const form=input.form, output=form.querySelector("[data-catalog-feedback]");
 const decoder=new TextDecoder("utf-8",{fatal:true});
 const bound=1024*1024;
 const decode=bytes=>decoder.decode(bytes);
 function entries(bytes){
  const view=new DataView(bytes.buffer), found=new Map();
  let end=bytes.length-22;
  while(end>=Math.max(0,bytes.length-65557)&&view.getUint32(end,true)!==0x06054b50)end--;
  if(end<0||view.getUint32(end,true)!==0x06054b50||view.getUint16(end+4,true)!==0||view.getUint16(end+6,true)!==0)throw Error("zip");
  const count=view.getUint16(end+10,true);
  let position=view.getUint32(end+16,true);
  if(count>256)throw Error("zip");
  for(let i=0;i<count;i++){
   if(view.getUint32(position,true)!==0x02014b50)throw Error("zip");
   const flags=view.getUint16(position+8,true),type=view.getUint16(position+10,true),length=view.getUint32(position+20,true),size=view.getUint32(position+24,true);
   const nameLength=view.getUint16(position+28,true),extra=view.getUint16(position+30,true),comment=view.getUint16(position+32,true),offset=view.getUint32(position+42,true);
   const name=decode(bytes.subarray(position+46,position+46+nameLength));
   if(found.has(name))throw Error("zip");
   found.set(name,{flags,type,length,size,offset});
   position+=46+nameLength+extra+comment;
  }
  return async name=>{
   const part=found.get(name);
   if(!part)return null;
   const {flags,type,length,size,offset}=part;
   if((flags&1)!==0||size>bound||view.getUint32(offset,true)!==0x04034b50)throw Error("zip");
   const start=offset+30+view.getUint16(offset+26,true)+view.getUint16(offset+28,true);
   if(start+length>bytes.length)throw Error("zip");
   const data=bytes.subarray(start,start+length);
   if(type===0){if(length!==size)throw Error("zip");return decode(data);}
   if(type!==8)throw Error("zip");
   const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
   let used=0;const chunks=[];
   try{
    while(true){
     const {value,done}=await reader.read();if(done)break;
     used+=value.length;if(used>size||used>bound)throw Error("zip");
     chunks.push(value);
    }
    if(used!==size)throw Error("zip");
    const content=new Uint8Array(size);let i=0;
    for(const chunk of chunks){content.set(chunk,i);i+=chunk.length;}
    return decode(content);
   }finally{await reader.cancel();}
  };
 }
 function xml(value){
  if(!value||/<!DOCTYPE/i.test(value))throw Error("xml");
  const doc=new DOMParser().parseFromString(value,"application/xml");
  if(doc.getElementsByTagName("parsererror").length)throw Error("xml");
  return doc;
 }
 const nodes=(parent,name)=>Array.from(parent.getElementsByTagNameNS("*",name));
 const contents=(parent,name)=>nodes(parent,name).map(n=>n.textContent).join("");
 function index(ref){
  const key=/^([A-Z]{1,2})[0-9]+$/.exec(ref)?.[1];
  if(!key)throw Error("cell");
  return Array.from(key).reduce((value,c)=>value*26+c.charCodeAt(0)-64,0)-1;
 }
 async function xlsx(file){
  const part=entries(new Uint8Array(await file.arrayBuffer()));
  const book=xml(await part("xl/workbook.xml"));
  const first=nodes(book,"sheet")[0];
  if(!first)throw Error("sheet");
  const rid=first.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships","id");
  const rel=nodes(xml(await part("xl/_rels/workbook.xml.rels")),"Relationship").find(r=>r.getAttribute("Id")===rid&&r.getAttribute("Type").endsWith("/worksheet")&&r.getAttribute("TargetMode")!=="External");
  const target=rel?.getAttribute("Target")?.replace(/^\/?xl\//,"");
  if(!/^worksheets\/[A-Za-z0-9_.-]+\.xml$/.test(target??""))throw Error("sheet");
  const sheet=xml(await part("xl/"+target)), shared=await part("xl/sharedStrings.xml");
  const strings=shared?nodes(xml(shared),"si").map(el=>contents(el,"t")):[];
  const rows=nodes(sheet,"row").filter(row=>nodes(row,"c").some(c=>contents(c,"t")||contents(c,"v")));
  if(rows.length<2||rows.length>251)throw Error("rows");
  let width=0;
  const values=rows.map((row,i)=>{
   const cells=[];
   for(const c of nodes(row,"c")){
    if(nodes(c,"f").length)throw Error("formula");
    const x=index(c.getAttribute("r")),type=c.getAttribute("t"),raw=contents(c,"v");
    const value=type==="inlineStr"?contents(c,"t"):type==="s"?strings[Number(raw)]:raw;
    if(i===0&&value)width=Math.max(width,x+1);
    if(value===undefined||i>0&&x>=width&&value)throw Error("cell");
    if(i===0||x<width)cells[x]=value;
   }
   return Array.from({length:width},(_,n)=>'"'+String(cells[n]??"").replaceAll('"','""')+'"').join("\t");
  });
  return values.join("\n");
 }
 input.addEventListener("change",async()=>{
  const file=input.files[0];if(!file)return;
  form.elements.catalog.value="";
  output.textContent="";
  form.querySelector("button").disabled=true;
  try{
   if(file.size>4*1024*1024)throw Error("size");
   const content=file.name.toLowerCase().endsWith(".xlsx")?await xlsx(file):decode(new Uint8Array(await file.arrayBuffer()));
   if(content.length>65536)throw Error("size");
   form.elements.catalog.value=content;
  }catch{
   output.textContent=document.documentElement.lang==="de"?"Datei konnte nicht gelesen werden. Nutzen Sie die Vorlage, CSV oder eine kopierte Tabelle.":"Dosya okunamadı. Şablonu, CSV’yi veya kopyala-yapıştır seçeneğini kullanın.";
  }finally{form.querySelector("button").disabled=false;}
 });
})();
`;
