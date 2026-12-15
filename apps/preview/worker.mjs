import {render} from "./view.mjs";
const headers={"Cache-Control":"no-store, private","X-Robots-Tag":"noindex, nofollow","X-Content-Type-Options":"nosniff","X-Frame-Options":"DENY","Referrer-Policy":"no-referrer","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'"};
export default {async fetch(request,env){
 if(!env.PREVIEW_PASSWORD||!env.PREVIEW_USERNAME) return new Response("Preview unavailable",{status:503,headers});
 const actual=request.headers.get("Authorization")||"";
 const expected="Basic "+btoa(env.PREVIEW_USERNAME+":"+env.PREVIEW_PASSWORD);
 const a=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(actual));
 const b=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(expected));
 const aa=new Uint8Array(a),bb=new Uint8Array(b);let diff=0;for(let i=0;i<aa.length;i++)diff|=aa[i]^bb[i];
 if(diff!==0) return new Response("Authentication required",{status:401,headers:{...headers,"WWW-Authenticate":'Basic realm="Sahin Dev Preview", charset="UTF-8"'}});
 const path=new URL(request.url).pathname;
 if(path!=="/"||!["GET","HEAD"].includes(request.method))return new Response("Not found",{status:404,headers});
 return new Response(request.method==="HEAD"?null:render(),{headers:{...headers,"Content-Type":"text/html; charset=utf-8"}});
}};
