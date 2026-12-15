import {randomBytes,randomInt,scryptSync,timingSafeEqual} from "node:crypto";
export function passwordRecord(password){
 if(typeof password!=="string"||password.length<12||password.length>128||!/^[\x20-\x7e]+$/.test(password)||!password.trim())throw Error("PASSWORD_INVALID");
 return hashPassword(password);
}
export const isPin = value => typeof value === "string" && /^[0-9]{6}$/.test(value);
export const generatePin = () => String(randomInt(1_000_000)).padStart(6,"0");
export function pinRecord(pin){
 if(!isPin(pin))throw Error("PASSWORD_INVALID");
 return {...hashPassword(pin),kind:"pin"};
}
function hashPassword(password){
 const salt=randomBytes(16).toString("hex");
 return {salt,hash:scryptSync(password,salt,32).toString("hex")};
}
export function verifyPassword(password,record){
 if(!record||(record.kind==="pin"?!isPin(password):typeof password!=="string"||password.length<12||password.length>128)||!/^[a-f0-9]{32}$/.test(record.salt??"")||!/^[a-f0-9]{64}$/.test(record.hash??""))return false;
 return timingSafeEqual(scryptSync(password,record.salt,32),Buffer.from(record.hash,"hex"));
}
export function credentialMatches(credential,password,now=Date.now()){
 if(!credential||credential.kind!=="staff")return false;
 if(credential.password){
  if(credential.activationUntil&&now>=credential.activationUntil)return false;
  return verifyPassword(password,credential.password);
 }
 if(typeof password!=="string"||typeof credential.token!=="string"||credential.token.length<32)return false;
 const a=Buffer.from(password),b=Buffer.from(credential.token);return a.length===b.length&&timingSafeEqual(a,b);
}
