// Immutable evidence and scoped review queue / Mal kabul gözlemi.
import { createHash, randomUUID } from "node:crypto";
import { actorFromDb } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
export function latestObservation(db,lineId){
 return db.prepare("SELECT * FROM receipt_observations WHERE line_id=? ORDER BY seq DESC LIMIT 1").get(lineId);
}
export function saveObservation(db,{input,plan,at}){
 const observed=JSON.stringify(input.observed),findings=JSON.stringify(plan.findings);
 const hash=createHash("sha256").update(JSON.stringify([input.receiptVersion,input.lineVersion,input.asOf,observed,findings,plan.status])).digest("hex");
 const previous=latestObservation(db,input.lineId);
 if(previous?.content_hash===hash)return previous;
 const id=randomUUID();
 db.prepare("INSERT INTO receipt_observations VALUES(?,?,?,?,?,?,?,?,?,?,?)").run(id,input.lineId,(previous?.seq??0)+1,input.receiptVersion,input.lineVersion,observed,findings,plan.status,input.actor.id,at,hash);
 return latestObservation(db,input.lineId);
}
export function receiptReviewQueue(db,{actorId,storeId}){
 requirePermission(actorFromDb(db,actorId),"receipt.approve",storeId);
 return db.prepare("SELECT o.*,l.product_id,l.expected_qty,r.id AS receipt_id FROM receipt_observations o JOIN receipt_lines l ON l.id=o.line_id JOIN receipts r ON r.id=l.receipt_id WHERE r.store_id=? AND r.status IN('draft','review') AND l.status IN('review','blocked') AND o.seq=(SELECT MAX(x.seq) FROM receipt_observations x WHERE x.line_id=l.id) ORDER BY o.at_utc").all(storeId).map(r=>({...r,observed:JSON.parse(r.observed_json),findings:JSON.parse(r.findings_json)}));
}
