// Shared local transaction helpers / Ortak kayıt işlemleri.
export function transaction(db, operation) {
  db.exec("PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000");
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = operation();
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}

export function actorFromDb(db, id) {
  const row = db.prepare("SELECT * FROM staff WHERE id=?").get(id);
  if (!row) throw Error("FORBIDDEN");
  const storeIds = db.prepare("SELECT store_id FROM staff_stores WHERE staff_id=?").all(id).map(r=>r.store_id);
  return { id:row.id, role:row.role, active:row.active===1, allStores:row.all_stores===1, storeIds };
}

export function businessDay(at,timezone) {
  const d=new Date(at);
  if(typeof at!=="string"||!at.endsWith("Z")||!Number.isFinite(d.getTime()))throw Error("INVALID_CLOCK");
  const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(d).map(x=>[x.type,x.value]));
  return p.year+"-"+p.month+"-"+p.day;
}

export function writeAudit(db,event) {
  db.prepare("INSERT INTO audit_events(id,actor_id,store_id,action,target_type,target_id,at_utc,before_json,after_json,correlation_id) VALUES(?,?,?,?,?,?,?,?,?,?)").run(event.id,event.actorId,event.storeId,event.action,event.targetType,event.targetId,event.at,event.before==null?null:JSON.stringify(event.before),event.after==null?null:JSON.stringify(event.after),event.correlationId);
}

export function outbox(db,{id,storeId,type,targetId,payload,at}) {
  db.prepare("INSERT INTO integration_outbox(id,store_id,event_type,aggregate_id,payload_json,state,created_at) VALUES(?,?,?,?,?,'pending',?)")
    .run(id,storeId,type,targetId,JSON.stringify(payload),at);
}
export function requireClock(at) {
  if(typeof at!=="string"||!at.endsWith("Z")||!Number.isFinite(Date.parse(at)))throw Error("INVALID_CLOCK");
}

// Read-only snapshots do not acquire a reserved writer lock.
export function readSnapshot(db,operation){
 db.exec("BEGIN DEFERRED");
 try{const result=operation();db.exec("COMMIT");return result;}
 catch(error){db.exec("ROLLBACK");throw error;}
}
