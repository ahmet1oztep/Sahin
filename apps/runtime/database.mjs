import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { loadSchema } from "../../packages/storage/schema-loader.mjs";
import { loadCentralSchema } from "../../packages/storage/central-snapshot-service.mjs";
export function openDatabase(path,kind){
 const db=new DatabaseSync(path);
 try{
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL");
  const version=db.prepare("PRAGMA user_version").get().user_version;
  if(version===0){
   if(db.prepare("SELECT name FROM sqlite_master WHERE type='table' LIMIT 1").get())throw Error("UNVERSIONED_DATABASE");
   db.exec("BEGIN IMMEDIATE");try{(kind==="local"?loadSchema:loadCentralSchema)(db);db.exec("PRAGMA user_version=2; COMMIT");}catch(e){db.exec("ROLLBACK");throw e;}
   }else if(version===1){
    // Additive, transactional migration; never discard prior inventory data.
    db.exec("BEGIN IMMEDIATE");
    try{db.exec(readFileSync(new URL("../../packages/storage/migrations/"+kind+"-v2.sql",import.meta.url),"utf8"));db.exec("PRAGMA user_version=2; COMMIT");}
    catch(error){db.exec("ROLLBACK");throw error;}
   }else if(version!==2)throw Error("UNSUPPORTED_DATABASE_VERSION");
  return db;
 }catch(e){db.close();throw e;}
}
