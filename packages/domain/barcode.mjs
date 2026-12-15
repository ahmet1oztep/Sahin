// GS1 subset / Barkod doğrulama / Barcode-Prüfung.
export function validCheckDigit(s){if(typeof s!=="string"||!/^\d{2,}$/.test(s))return false;let sum=0;for(let i=s.length-2,w=3;i>=0;i--,w=4-w)sum+=Number(s[i])*w;return (10-sum%10)%10===Number(s.at(-1));}
export function gtinKey(s){return typeof s==="string"&&[8,12,13,14].includes(s.length)&&validCheckDigit(s)?s.padStart(14,"0"):null;}
const specs={"00":18,"01":14,"02":14,"10":0,"15":6,"17":6,"37":0};
function parseElements(s,hri){
 const out={};let i=0;
 while(i<s.length){
 let ai,val;if(hri){const m=/^\((\d{2})\)/.exec(s.slice(i));if(!m)throw Error("unsupported");ai=m[1];i+=m[0].length;const next=s.indexOf("(",i);val=s.slice(i,next<0?s.length:next);i=next<0?s.length:next;}else{
 ai=s.slice(i,i+2);i+=2;if(!Object.hasOwn(specs,ai))throw Error("unsupported");
 if(specs[ai]){val=s.slice(i,i+specs[ai]);i+=specs[ai];}else{const end=s.indexOf("\x1d",i);val=s.slice(i,end<0?s.length:end);i=end<0?s.length:end+1;}
 if(s[i]==="\x1d")i++;}
 if(!Object.hasOwn(specs,ai)||Object.hasOwn(out,ai)||!val||specs[ai]&&(!/^\d+$/.test(val)||val.length!==specs[ai]))throw Error("invalid");
 if(ai==="10"&&(!/^[\x20-\x7e]{1,20}$/.test(val)))throw Error("invalid");
 if(ai==="37"&&(!/^\d{1,8}$/.test(val)||Number(val)<1))throw Error("invalid");out[ai]=val;
 }return out;
}
// Date values stay raw; century/day-00 interpretation needs explicit adapter policy.
export function decodeScan(raw,{symbology=null}={}){
 if(typeof raw!=="string"||raw.length>256)return {kind:"invalid",reason:"format"};
 const s=raw.trim();if(!s)return {kind:"invalid",reason:"format"};
 if(/^\d+$/.test(s)&&[8,12,13,14].includes(s.length)){const key=gtinKey(s);return key?{kind:"gtin",gtin:key}:{kind:"invalid",reason:"checksum"};}
 const prefix=/^\](?:C1|d2|Q3)/.exec(s);const hri=s.startsWith("(");const gs1=!!prefix||hri||symbology==="GS1";
 if(!gs1)return {kind:"unknown",code:s};
 let a;try{a=parseElements(prefix?s.slice(prefix[0].length):s,hri);}catch{return {kind:"unsupported",reason:"gs1_elements"};}
 if(["01","02"].some(k=>a[k]&&!gtinKey(a[k]))||a["00"]&&!validCheckDigit(a["00"]))return {kind:"invalid",reason:"checksum"};
 if(a["01"]&&a["02"]||a["15"]&&a["17"]||a["37"]&&!a["02"])return {kind:"unsupported",reason:"ambiguous"};
 return {kind:a["00"]?"logistic":a["01"]?"gtin":a["02"]?"contained":"metadata",gtin:a["01"]?gtinKey(a["01"]):null,containedGtin:a["02"]?gtinKey(a["02"]):null,sscc:a["00"]??null,batch:a["10"]??null,dateRaw:a["17"]??a["15"]??null,dateKind:a["17"]?"USE":a["15"]?"MHD":null,count:a["37"]?Number(a["37"]):null};
}
export function matchScan(scan,catalog){
 if(!["gtin","contained"].includes(scan.kind))return {status:"unresolved"};
 const key=scan.gtin??scan.containedGtin;
 const matches=catalog.filter(p=>gtinKey(p.gtin)===key);
 return matches.length===1?{status:"matched",item:matches[0]}:{status:matches.length?"ambiguous":"unknown"};
}

// Explicit internal codes and canonical GTIN keys.
export function catalogCode(raw, kind = "auto") {
  if (typeof raw !== "string") return null;
  const code = raw.trim();
  if (!/^[A-Za-z0-9._-]{1,64}$/.test(code)) return null;
  if (kind === "internal") return { kind, key: "internal:" + code };
  const gtin = gtinKey(code);
  if (gtin) return { kind: "gtin", key: "gtin:" + gtin };
  if (kind === "gtin" || /^(?:\d{8}|\d{12,14})$/.test(code)) return null;
  return { kind: "internal", key: "internal:" + code };
}
