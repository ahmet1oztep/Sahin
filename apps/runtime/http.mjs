// Small HTTP boundary; loopback by default, TLS mandatory for network access.
import { createServer } from "node:http";
import { createServer as secureServer } from "node:https";
import { readFileSync } from "node:fs";
import { timingSafeEqual } from "node:crypto";
export function equalSecret(a,b){
 if(typeof a!=="string"||typeof b!=="string"||b.length<32)return false;
 const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y);
}
export async function binaryBody(req,max=8*1024*1024){
 let n=0;const parts=[];for await(const part of req){n+=part.length;if(n>max)throw Error("BODY_TOO_LARGE");parts.push(part);}
 return Buffer.concat(parts);
}
export async function body(req,max=8*1024*1024){return (await binaryBody(req,max)).toString("utf8");}
export function reply(res,status,value){
 res.writeHead(status,{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});res.end(JSON.stringify(value));
}
export function serverFor(config,handler){
 const host=config.host??"127.0.0.1";
 const loopback=["127.0.0.1","::1"].includes(host);
 if(!loopback&&(!config.tlsKey||!config.tlsCert))throw Error("NETWORK_TLS_REQUIRED");
 const server=(config.tlsKey&&config.tlsCert?secureServer({key:readFileSync(config.tlsKey),cert:readFileSync(config.tlsCert)},handler):createServer(handler));
 server.requestTimeout=15000;server.headersTimeout=10000;
 return server;
}
export function handleError(res,error){
 const code=String(error?.message??"ERROR");
 const safe=/^[A-Z0-9_]{1,80}$/.test(code)?code:"REQUEST_FAILED";
 reply(res,safe==="FORBIDDEN"?403:safe==="BODY_TOO_LARGE"?413:400,{error:safe});
}
