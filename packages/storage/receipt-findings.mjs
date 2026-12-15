// A repeated scan updates the same incident; routine rescans do not spam managers.
import { randomUUID } from "node:crypto";
export function saveReceiptFindings(db,{receipt,line,actor,findings,status,at,observationId}){
 const active=new Set(findings.map(f=>f.code));
 const previous=db.prepare("SELECT i.* FROM incidents i JOIN receipt_line_incidents x ON x.incident_id=i.id WHERE x.line_id=?").all(line.id);
 for(const f of findings){
  const old=previous.find(i=>i.code===f.code);
  const target=status==="awaiting_approval"?"awaiting_approval":"detected";
  if(old){
   if(observationId)db.prepare("INSERT OR IGNORE INTO incident_observations VALUES(?,?)").run(old.id,observationId);
   if(old.status===target)continue;
   change(db,old,actor.id,target,"recheck",at);
   continue;
  }
  const id=randomUUID();
  db.prepare("INSERT INTO incidents(id,store_id,receipt_id,code,severity,route,status,opened_by,opened_at,version,source_kind,source_id) VALUES(?,?,?,?,?,?,?,?,?,1,'receipt',?)").run(id,receipt.store_id,receipt.id,f.code,f.severity,f.route,target,actor.id,at,receipt.id);
  db.prepare("INSERT INTO receipt_line_incidents VALUES(?,?,?)").run(line.id,id,f.code);
  if(observationId)db.prepare("INSERT INTO incident_observations VALUES(?,?)").run(id,observationId);
  db.prepare("INSERT INTO incident_events VALUES(?,?,?,?,?,?,?,?)").run(randomUUID(),id,actor.id,at,null,target,"detected",1);
 }
 for(const old of previous)if(!active.has(old.code)&&!["resolved","rejected"].includes(old.status))change(db,old,actor.id,"resolved","rescanned",at);
}
function change(db,old,actorId,status,reason,at){
 db.prepare("UPDATE incidents SET status=?,version=version+1 WHERE id=? AND version=?").run(status,old.id,old.version);
 db.prepare("INSERT INTO incident_events VALUES(?,?,?,?,?,?,?,?)").run(randomUUID(),old.id,actorId,at,old.status,status,reason,old.version+1);
}
export function resolveReceiptFindings(db,{lineId,actorId,at,rejected=false}){
 const rows=db.prepare("SELECT i.* FROM incidents i JOIN receipt_line_incidents x ON x.incident_id=i.id WHERE x.line_id=? AND i.status NOT IN('resolved','rejected')").all(lineId);
 for(const old of rows)change(db,old,actorId,rejected?"rejected":"resolved",rejected?"rejected_goods":"posted",at);
}
