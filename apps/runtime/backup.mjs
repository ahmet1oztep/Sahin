// SQLite consistent backups (not a raw copy of an active WAL database).
import { existsSync,mkdirSync,renameSync,rmSync,readdirSync,statSync } from "node:fs";
import { resolve,join } from "node:path";
import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
export function dailyBackup(db,dir,kind,at=new Date()){
 if(!["local","central"].includes(kind))throw Error("INVALID_RUNTIME_KIND");
 const day=at.toISOString().slice(0,10),root=resolve(dir),filename=kind+"-"+day+".sqlite";
 mkdirSync(root,{recursive:true,mode:0o700});
 const target=join(root,filename);if(existsSync(target))return {path:target,created:false};
 const temporary=join(root,".partial-"+randomUUID()+".sqlite");
 try{
  db.prepare("VACUUM INTO ?").run(temporary);
  const check=new DatabaseSync(temporary,{readOnly:true});try{if(check.prepare("PRAGMA integrity_check").get().integrity_check!=="ok"||check.prepare("PRAGMA foreign_key_check").all().length)throw Error("BACKUP_INVALID");}finally{check.close();}
  if(existsSync(target))return {path:target,created:false};
  renameSync(temporary,target);return {path:target,created:true};
 }finally{if(existsSync(temporary))rmSync(temporary,{force:true});}
}
export function startBackupLoop(db,config,kind){
 if(!config.backupDir)return ()=>{};
 const tick=()=>{try{dailyBackup(db,config.backupDir,kind);}catch{console.error("BACKUP_FAILED: inspect private backup folder and free space.");}};
 tick();const timer=setInterval(tick,3600000);timer.unref();return ()=>clearInterval(timer);
}
