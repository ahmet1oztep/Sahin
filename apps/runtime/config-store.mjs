// Atomic replace of private runtime configuration; never print secrets.
import {writeFileSync,renameSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
export function atomicConfig(dir,cfg){
 const tmp=join(dir,".config-"+randomUUID()+".json");try{writeFileSync(tmp,JSON.stringify(cfg,null,2),{flag:"wx",mode:0o600});renameSync(tmp,join(dir,"config.json"));}finally{rmSync(tmp,{force:true});}
}
