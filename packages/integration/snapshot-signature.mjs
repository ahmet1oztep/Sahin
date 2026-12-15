// Exact bytes authenticated with per-store secret supplied by the trusted runtime.
import { createHmac, timingSafeEqual } from "node:crypto";
function keyBytes(key){
 if(!(typeof key==="string"||Buffer.isBuffer(key))||Buffer.byteLength(key)<32)throw Error("SIGNING_KEY_REQUIRED");
 return key;
}
export function signSnapshot(json,key){
 if(typeof json!=="string"||Buffer.byteLength(json)>8*1024*1024)throw Error("INVALID_SNAPSHOT_SIZE");
 return createHmac("sha256",keyBytes(key)).update("sahin-stock-v2\n").update(json).digest("hex");
}
export function authenticateSnapshot(json,signature,key){
 if(typeof signature!=="string"||! /^[a-f0-9]{64}$/.test(signature))throw Error("INVALID_SIGNATURE");
 const expected=signSnapshot(json,key);
 if(!timingSafeEqual(Buffer.from(signature,"hex"),Buffer.from(expected,"hex")))throw Error("INVALID_SIGNATURE");
}
