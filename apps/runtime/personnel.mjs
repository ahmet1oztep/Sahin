// Online staff administration; never grants owner rights or touches POS credentials.
import {randomBytes,randomUUID} from "node:crypto";
import {passwordRecord,verifyPassword} from "./passwords.mjs";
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
 .map(r=>({id:r.id,role:r.role,active:r.active===1,name:config.credentials?.find(c=>c.actorId===r.id)?.displayName??r.id,editable:allowed(ctx.actor,r.role)&&r.id!==ctx.actor.id&&r.id!==config.transfer?.actorId&&r.id!==config.campaignActorId}));
}
export function changeOwnPassword(db,dir,config,ctx,password,confirm){
 if(!dir||config.recoveryPending||!can(ctx.actor,"stock.read",ctx.storeId))throw Error("FORBIDDEN");
 if(password!==confirm)throw Error("PASSWORD_MISMATCH");
 const record=passwordRecord(password);
 const old=config.credentials.find(c=>c.kind==="staff"&&c.actorId===ctx.actor.id);
 if(!old)throw Error("FORBIDDEN");
 // A temporary code cannot be retained as the permanent password.
 if(old.activationUntil&&verifyPassword(password,old.password))throw Error("PASSWORD_INVALID");
 const next={...old,password:record};delete next.activationUntil;
 save(dir,config,config.credentials.map(c=>c===old?next:c));audit(db,ctx,ctx.actor.id,"password");
 return {status:"password_changed"};
}
export function managePersonnel(db,dir,config,ctx,input){
 if(!dir||config.recoveryPending||!mayManage(ctx.actor,ctx.storeId))throw Error("FORBIDDEN");
 const {actorId,action,role}=input;
 if(!/^P[A-F0-9]{8}$/.test(actorId??"")&&!(typeof actorId==="string"&&/^[A-Za-z0-9_-]{1,64}$/.test(actorId)))throw Error("INVALID_STAFF");
 const existing=config.credentials.find(c=>c.actorId===actorId);
 const row=db.prepare("SELECT s.role,s.active FROM staff s JOIN staff_stores x ON x.staff_id=s.id WHERE s.id=? AND x.store_id=?").get(actorId,ctx.storeId);
 if(existing?.kind==="pos"||actorId===ctx.actor.id||actorId===config.transfer?.actorId||actorId===config.campaignActorId||row&&!allowed(ctx.actor,row.role))throw Error("FORBIDDEN");
 if(action==="add"||action==="reset"){
  if(action==="add"&&(!allowed(ctx.actor,role)||existing||row&&row.role!==role)||action==="reset"&&(!existing||!row||!row.active))throw Error("INVALID_STAFF");
  const name=action==="add"?String(input.name??"").trim():existing.displayName??actorId;
  if(!name||name.length>100||/[\x00-\x1f]/.test(name))throw Error("INVALID_TEXT");
  const code=randomBytes(12).toString("base64url"),activationUntil=Date.now()+15*60*1000;
  const next={kind:"staff",actorId,token:randomBytes(32).toString("hex"),displayName:name,password:passwordRecord(code),activationUntil};
  if(action==="add"&&!row)transaction(db,()=>{db.prepare("INSERT INTO staff(id,role) VALUES(?,?)").run(actorId,role);db.prepare("INSERT INTO staff_stores VALUES(?,?)").run(actorId,ctx.storeId);});
  save(dir,config,[...config.credentials.filter(c=>c.actorId!==actorId),next]);audit(db,ctx,actorId,action);
  return {status:"activation_created",actorId,activation:code};
 }
 if(!row||!existing||!["enable","disable","role"].includes(action))throw Error("INVALID_STAFF");
 if(action==="role"&&!allowed(ctx.actor,role))throw Error("FORBIDDEN");
 transaction(db,()=>{if(action==="role")db.prepare("UPDATE staff SET role=? WHERE id=?").run(role,actorId);else db.prepare("UPDATE staff SET active=? WHERE id=?").run(action==="enable"?1:0,actorId);audit(db,ctx,actorId,action);});
 return {status:"personnel_updated"};
}
