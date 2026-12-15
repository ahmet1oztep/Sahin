import {readFileSync,existsSync} from "node:fs";
import {join,resolve} from "node:path";
import {lockRuntime} from "./runtime-lock.mjs";
import {openDatabase} from "./database.mjs";
import {actorFromDb} from "../../packages/storage/db-helpers.mjs";
import {changeOwnPassword} from "./personnel.mjs";
let unlock,db;
try{
 let size=0;const chunks=[];for await(const chunk of process.stdin){size+=chunk.length;if(size>4096)throw Error("PLAN_TOO_LARGE");chunks.push(chunk);}
 const input=JSON.parse(Buffer.concat(chunks).toString("utf8")),dir=resolve(process.argv[3]),file=join(dir,"local.sqlite");
 if(process.argv[2]!=="local"||!existsSync(file))throw Error("DATABASE_MISSING");
 unlock=lockRuntime(dir);
 const config=JSON.parse(readFileSync(join(dir,"config.json"),"utf8"));
 if(config.recoveryPending)throw Error("RECOVERY_PENDING");
 db=openDatabase(file,"local");
 const actor=actorFromDb(db,input.actorId);
 if(actor.role!=="owner"||!actor.active||!actor.storeIds.includes(config.storeId))throw Error("FORBIDDEN");
 changeOwnPassword(db,dir,config,{actor,storeId:config.storeId,at:new Date().toISOString()},input.password,input.password);
 console.log("KURULUM_OK");
}catch(error){console.log("KURULUM_ERROR "+(/^[A-Z0-9_]{1,80}$/.test(error.message)?error.message:"SETUP_FAILED"));process.exitCode=1;}
finally{db?.close();unlock?.();}
