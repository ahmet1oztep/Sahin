const key = name => name.normalize("NFKC").toLowerCase();
export function staffName(name){
 if(typeof name!=="string"||!name.trim()||name.trim().length>100||/[\p{C}:]/u.test(name))throw Error("INVALID_TEXT");
 return name.trim().normalize("NFC");
}
export function loginName(credential){
 return credential.loginName??credential.actorId;
}
export function availableLogin(name,credentials,except){
 const used=new Set(credentials.filter(c=>c.kind==="staff"&&c.actorId!==except).map(c=>key(loginName(c))));
 let candidate=name;
 for(let n=2;used.has(key(candidate));n++)candidate=name+" ("+n+")";
 return candidate;
}
export function findStaff(credentials,name){
 const normalized=key(name.trim());
 return credentials.find(c=>c.kind==="staff"&&loginName(c)===name.trim())??credentials.find(c=>c.kind==="staff"&&key(loginName(c))===normalized);
}
