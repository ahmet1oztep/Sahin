// Exclusive process lock. Stale locks require administrator review, not automatic takeover.
import {mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
export function lockRuntime(dir){
 const path=join(dir,"runtime.lock");mkdirSync(dir,{recursive:true});
 try{writeFileSync(path,String(process.pid),{flag:"wx",mode:0o600});}catch(e){
  if(e.code!=="EEXIST")throw e;
  const pid=Number(readFileSync(path,"utf8"));if(!Number.isSafeInteger(pid)||pid<=0)throw Error("RUNTIME_LOCK_REVIEW");
  try{process.kill(pid,0);throw Error("RUNTIME_RUNNING");}catch(err){if(err.code!=="ESRCH")throw err;}
  // Stale locks are deliberately not reclaimed automatically: avoid racing another installer.
  throw Error("STALE_RUNTIME_LOCK_REVIEW");
 }
 const unlock=()=>{try{if(readFileSync(path,"utf8")===String(process.pid))rmSync(path);}catch{}};
 process.once("exit",unlock);return ()=>{process.removeListener("exit",unlock);unlock();};
}
