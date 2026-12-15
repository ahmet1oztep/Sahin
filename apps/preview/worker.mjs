import {renderPos,posSale} from "./pos-view.mjs";
import {renderCustomer} from "./customer-view.mjs";
import {previewUiScript} from "./preview-controls.mjs";
import {selection} from "./designs.mjs";
import {render} from "./view.mjs";
import {simulateSale} from "./domain.mjs";
import {renderWarehouse} from "./warehouse-view.mjs";
import {warehousePreview} from "./warehouse-model.mjs";
import {renderImport} from "./import-view.mjs";
const headers={"Cache-Control":"no-store, private","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'"};
export default {async fetch(request,env){
 if(!env.PREVIEW_PASSWORD||!env.PREVIEW_USERNAME)return new Response("Preview unavailable",{status:503,headers});
 const actual=request.headers.get("Authorization")||"",expected="Basic "+btoa(env.PREVIEW_USERNAME+":"+env.PREVIEW_PASSWORD);
 const dig=async s=>new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));const a=await dig(actual),b=await dig(expected);let diff=0;for(let i=0;i<a.length;i++)diff|=a[i]^b[i];
 if(diff!==0)return new Response("Authentication required",{status:401,headers:{...headers,"WWW-Authenticate":'Basic realm="Sahin Dev Preview", charset="UTF-8"'}});
 const url=new URL(request.url);
 if(url.pathname==="/preview-ui.js"&&["GET","HEAD"].includes(request.method))return new Response(request.method==="HEAD"?null:previewUiScript,{headers:{...headers,"Content-Type":"application/javascript; charset=utf-8"}});
 if(!["/","/import","/warehouse","/pos","/customer"].includes(url.pathname)||!["GET","HEAD","POST"].includes(request.method))return new Response("Not found",{status:404,headers});
 const lang=url.searchParams.get("lang")==="de"?"de":"tr";let result=null;const defaults=url.pathname==="/pos"?["compact","midnight"]:url.pathname==="/customer"?["executive","emerald"]:["executive","obsidian"];const choice=selection(url.searchParams.get("design")??defaults[0],url.searchParams.get("theme")??defaults[1]);
 if(url.pathname==="/customer"){
  if(request.method==="POST")return new Response("Method not allowed",{status:405,headers:{...headers,Allow:"GET, HEAD"}});
  return new Response(request.method==="HEAD"?null:renderCustomer({lang,...choice,q:(url.searchParams.get("q")||"").slice(0,100)}),{headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
 }
 if(url.pathname==="/pos"){
  let barcode=(url.searchParams.get("barcode")||"").slice(0,256),result=null;
  if(request.method==="POST"){if(request.headers.get("Origin")!==url.origin)return new Response("Forbidden",{status:403,headers});if(!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return new Response("Unsupported media type",{status:415,headers});const body=await request.text();if(body.length>4096)return new Response("Too large",{status:413,headers});const form=new URLSearchParams(body);barcode=(form.get("barcode")||"").slice(0,256);result=posSale(form);}
  return new Response(request.method==="HEAD"?null:renderPos({lang,...choice,barcode,result}),{headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
 }
 if(url.pathname==="/warehouse"){
  let result=null;
  if(request.method==="POST"){if(request.headers.get("Origin")!==url.origin)return new Response("Forbidden",{status:403,headers});if(!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return new Response("Unsupported media type",{status:415,headers});const body=await request.text();if(body.length>4096)return new Response("Too large",{status:413,headers});result=warehousePreview(new URLSearchParams(body));}
  return new Response(request.method==="HEAD"?null:renderWarehouse({lang,...choice,screen:url.searchParams.get("screen"),result}),{headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
 }
 if(url.pathname==="/import"){let args={lang,...choice};if(request.method==="POST"){if(request.headers.get("Origin")!==url.origin)return new Response("Forbidden",{status:403,headers});if(!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return new Response("Unsupported media type",{status:415,headers});const body=await request.text();if(body.length>220000)return new Response("Too large",{status:413,headers});const form=new URLSearchParams(body);args={lang,...choice,raw:form.get("csv")||"",mapping:Object.fromEntries(["externalId","barcode","name","price"].map(k=>[k,(form.get(k)||"").slice(0,120)])),submitted:true};}return new Response(request.method==="HEAD"?null:renderImport(args),{headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});}

 if(request.method==="POST"){if(request.headers.get("Origin")!==url.origin)return new Response("Forbidden",{status:403,headers});if(!request.headers.get("Content-Type")?.startsWith("application/x-www-form-urlencoded"))return new Response("Unsupported media type",{status:415,headers});const body=await request.text();if(body.length>2048)return new Response("Too large",{status:413,headers});const form=new URLSearchParams(body);result=simulateSale(form.get("lot"),Number(form.get("qty")));}
 return new Response(request.method==="HEAD"?null:render({lang,...choice,q:(url.searchParams.get("q")||"").slice(0,100),filter:url.searchParams.get("filter")||"all",result}),{headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
}};
