// Offline owner-only staff maintenance; the POS machine account stays protected.
import {randomUUID,randomBytes} from 'node:crypto';
import {equalSecret} from './http.mjs';
import {atomicConfig} from './config-store.mjs';
import {transaction} from '../../packages/storage/db-helpers.mjs';
export function staffMaintenance(db,dir,config,{ownerId,ownerToken,action,actorId,role}){
 const owner=config.credentials.find(c=>c.kind==="staff"&&c.actorId===ownerId&&equalSecret(ownerToken,c.token));
 const scope=db.prepare("SELECT s.role,s.active FROM staff s JOIN staff_stores x ON x.staff_id=s.id WHERE s.id=? AND x.store_id=?").get(ownerId,config.storeId);
 if(!owner||scope?.role!=="owner"||scope.active!==1)throw Error("FORBIDDEN");
 if(!/^[A-Za-z0-9_-]{1,64}$/.test(actorId??"")||!["add","rotate","disable","enable"].includes(action))throw Error("INVALID_STAFF");
 const old=config.credentials.find(c=>c.actorId===actorId);
 const row=db.prepare("SELECT s.role,s.active FROM staff s JOIN staff_stores x ON x.staff_id=s.id WHERE s.id=? AND x.store_id=?").get(actorId,config.storeId);
 if(old?.kind==="pos"||actorId===ownerId&&action==="disable"||actorId===config.transfer?.actorId&&action==="disable")throw Error("PROTECTED_ACCOUNT");
 const token=randomBytes(32).toString("hex"),next={...config,credentials:[...config.credentials]};
 if(action==="add"){
  if(old||!["manager","warehouse","cashier","auditor"].includes(role)||row&&row.role!==role)throw Error("INVALID_STAFF");
  // DB first: failure to save config leaves a non-authenticating row, retry can finish it.
  transaction(db,()=>{if(!row){db.prepare("INSERT INTO staff(id,role) VALUES(?,?)").run(actorId,role);db.prepare("INSERT INTO staff_stores VALUES(?,?)").run(actorId,config.storeId);}});
  next.credentials.push({kind:"staff",actorId,token});
 }else{
  if(!old||!row)throw Error("STAFF_NOT_FOUND");
  if(action==="rotate")next.credentials=next.credentials.map(c=>c.actorId===actorId?{...c,token}:c);
  else db.prepare("UPDATE staff SET active=? WHERE id=?").run(action==="enable"?1:0,actorId);
 }
 if(["add","rotate"].includes(action))atomicConfig(dir,next);
 db.prepare("INSERT INTO audit_events(id,actor_id,store_id,action,target_type,target_id,at_utc,after_json) VALUES(?,?,?,?,?,?,?,?)").run(randomUUID(),ownerId,config.storeId,"users.manage","staff",actorId,new Date().toISOString(),JSON.stringify({operation:action}));
 return {actorId,token:["add","rotate"].includes(action)?token:null};
}
