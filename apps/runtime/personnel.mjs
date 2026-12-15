// Online staff administration; never grants owner rights or touches POS credentials.
import {randomUUID} from "node:crypto";
import {generatePin,pinRecord,verifyPassword} from "./passwords.mjs";
import {availableLogin,loginName,staffName} from "./staff-names.mjs";
import {atomicConfig} from "./config-store.mjs";
import {transaction} from "../../packages/storage/db-helpers.mjs";
import {can} from "../../packages/domain/permissions.mjs";
const roles=["manager","warehouse","cashier","auditor"];
export function mayManage(actor,storeId){return can(actor,"stock.read",storeId)&&["owner","manager"].includes(actor.role);}
const allowed=(actor,role)=>roles.includes(role)&&(actor.role==="owner"||role!=="manager");
function audit(db,ctx,id,action){
 db.prepare("INSERT INTO audit_events(id,actor_id,store_id,action,target_type,target_id,at_utc,after_json) VALUES(?,?,?,?,?,?,?,?)").run(randomUUID(),ctx.actor.id,ctx.storeId,"users.manage","staff",id,ctx.at,JSON.stringify({operation:action}));
}
function save(dir,config,credentials){
 const next={...config,credentials};atomicConfig(dir,next);config.credentials=credentials;
}
export function listPersonnel(db,config,ctx){
 if(!mayManage(ctx.actor,ctx.storeId))throw Error("FORBIDDEN");
 return db.prepare("SELECT s.id,s.role,s.active FROM staff s JOIN staff_stores x ON x.staff_id=s.id WHERE x.store_id=? ORDER BY s.id").all(ctx.storeId)
 .filter(r=>config.credentials?.find(c=>c.actorId===r.id)?.kind!=="pos")
 .map(r=>{
  const credential=config.credentials?.find(c=>c.actorId===r.id);
  return {id:r.id,role:r.role,active:r.active===1,name:credential?.displayName??r.id,login:credential?loginName(credential):r.id,editable:allowed(ctx.actor,r.role)&&r.id!==ctx.actor.id&&r.id!==config.transfer?.actorId&&r.id!==config.campaignActorId};
 });
}
export function changeOwnPassword(db,dir,config,ctx,password,confirm){
 if(!dir||config.recoveryPending||!can(ctx.actor,"stock.read",ctx.storeId))throw Error("FORBIDDEN");
 if(password!==confirm)throw Error("PASSWORD_MISMATCH");
 const record=pinRecord(password);
 const old=config.credentials.find(c=>c.kind==="staff"&&c.actorId===ctx.actor.id);
 if(!old)throw Error("FORBIDDEN");
 // A temporary code cannot be retained as the permanent password.
 if(old.activationUntil&&verifyPassword(password,old.password))throw Error("PASSWORD_INVALID");
 const next={...old,password:record};delete next.activationUntil;delete next.token;
 if(!next.loginName&&next.displayName)next.loginName=availableLogin(staffName(next.displayName),config.credentials,next.actorId);
 save(dir,config,config.credentials.map(c=>c===old?next:c));audit(db,ctx,ctx.actor.id,"password");
 return {status:"password_changed"};
}
export function managePersonnel(db,dir,config,ctx,input){
 if(!dir||config.recoveryPending||!mayManage(ctx.actor,ctx.storeId))throw Error("FORBIDDEN");
 const {action,role}=input;
 const actorId=input.actorId|| (action==="add"?randomUUID():null);
 if(!/^P[A-F0-9]{8}$/.test(actorId??"")&&!(typeof actorId==="string"&&/^[A-Za-z0-9_-]{1,64}$/.test(actorId)))throw Error("INVALID_STAFF");
 const existing=config.credentials.find(c=>c.actorId===actorId);
 const row=db.prepare("SELECT s.role,s.active FROM staff s JOIN staff_stores x ON x.staff_id=s.id WHERE s.id=? AND x.store_id=?").get(actorId,ctx.storeId);
 if(existing?.kind==="pos"||actorId===ctx.actor.id||actorId===config.transfer?.actorId||actorId===config.campaignActorId||row&&!allowed(ctx.actor,row.role))throw Error("FORBIDDEN");
 if(action==="add"||action==="reset"){
  if(action==="add"&&(!allowed(ctx.actor,role)||existing||row&&row.role!==role)||action==="reset"&&(!existing||!row||!row.active))throw Error("INVALID_STAFF");
  const name=action==="add"?staffName(input.name):existing.displayName??actorId;
  const generated=!input.pin,code=generated?generatePin():input.pin;
  const login=action==="add"||!existing.loginName?availableLogin(staffName(name),config.credentials,actorId):existing.loginName;
  const next={kind:"staff",actorId,displayName:name,loginName:login,password:pinRecord(code)};
  if(generated)next.activationUntil=Date.now()+15*60*1000;
  if(action==="add"&&!row)transaction(db,()=>{db.prepare("INSERT INTO staff(id,role) VALUES(?,?)").run(actorId,role);db.prepare("INSERT INTO staff_stores VALUES(?,?)").run(actorId,ctx.storeId);});
  save(dir,config,[...config.credentials.filter(c=>c.actorId!==actorId),next]);audit(db,ctx,actorId,action);
  return {status:"activation_created",actorId,login,activation:generated?code:null};
 }
 if(!row||!existing||!["enable","disable","role","rename"].includes(action))throw Error("INVALID_STAFF");
 if(action==="rename"){
  const name=staffName(input.name);
  const next={...existing,displayName:name,loginName:availableLogin(name,config.credentials,actorId)};
  save(dir,config,config.credentials.map(c=>c===existing?next:c));audit(db,ctx,actorId,action);
  return {status:"personnel_updated"};
 }
 if(action==="role"&&!allowed(ctx.actor,role))throw Error("FORBIDDEN");
 transaction(db,()=>{if(action==="role")db.prepare("UPDATE staff SET role=? WHERE id=?").run(role,actorId);else db.prepare("UPDATE staff SET active=? WHERE id=?").run(action==="enable"?1:0,actorId);audit(db,ctx,actorId,action);});
 return {status:"personnel_updated"};
}
