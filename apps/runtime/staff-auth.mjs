// Exact host/origin and staff credential checks. POS machine credentials cannot log into the browser.
import { equalSecret } from './http.mjs';
export function requestOrigin(req,config){
 const tls=!!req.socket.encrypted,host=config.host??"127.0.0.1",port=req.socket.localPort;
 // Exact configured origin or loopback host, not an untrusted forwarded header.
 const protocol=tls?"https:":"http:";
 if(config.uiOrigin){const u=new URL(config.uiOrigin);if(u.protocol!==protocol||u.origin!==config.uiOrigin||req.headers.host!==u.host)return null;return u.origin;}
 const authority=(host==="::1"?"[::1]":host)+":"+port;
 if(req.headers.host!==authority)return null;
 return protocol+"//"+authority;
}
export function staffCredential(req,config){
 const h=req.headers.authorization??"";
 if(!h.startsWith("Basic ")||h.length>8192)return null;
 let value;try{value=Buffer.from(h.slice(6),"base64").toString("utf8");}catch{return null;}
 const i=value.indexOf(":");if(i<1)return null;
 return (config.credentials??[]).find(c=>c.kind==="staff"&&c.actorId===value.slice(0,i)&&equalSecret(value.slice(i+1),c.token))??null;
}
