// Exact host/origin and staff credential checks. POS machine credentials cannot log into the browser.
import { credentialMatches } from './passwords.mjs';
import { findStaff } from './staff-names.mjs';
// Bound failed authentication work per runtime, independent of supplied user IDs.
const failures=new WeakMap();
function limited(config){const now=Date.now(),v=failures.get(config);return v&&now<v.until&&v.count>=20;}
function failed(config){const now=Date.now(),v=failures.get(config);if(!v||now>=v.until)failures.set(config,{until:now+60000,count:1});else v.count++;}
const pinFailures=new WeakMap();
function pinAttempts(config,actorId){
 let attempts=pinFailures.get(config);
 if(!attempts){attempts=new Map();pinFailures.set(config,attempts);}
 const now=Date.now();
 let entry=attempts.get(actorId);
 if(!entry||entry.until<=now){entry={until:now+15*60_000,count:0};attempts.set(actorId,entry);}
 return entry;
}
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
 if(limited(config))return null;
 const credential=findStaff(config.credentials??[],value.slice(0,i));
 const attempts=credential?.password?.kind==="pin"?pinAttempts(config,credential.actorId):null;
 if(attempts?.count>=5){failed(config);return null;}
 if(credentialMatches(credential,value.slice(i+1)))return credential;
 if(attempts)attempts.count++;
 failed(config);return null;
}
