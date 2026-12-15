// One consistent SQLite read snapshot, scoped to the manager's store.
import { createHash } from "node:crypto";
import { transaction,actorFromDb,requireClock,businessDay } from "./db-helpers.mjs";
import { requirePermission } from "../domain/permissions.mjs";
import { readStockModel } from "./stock-read-model.mjs";
import { publishedOfferForRow,publishedCampaignEvidence } from "./campaign-stock.mjs";
import { stockSnapshotCsv } from "../integration/stock-snapshot.mjs";
export function exportStockSnapshot(db,{actorId,storeId,at},{revisionFloor=0}={}){
 if(!Number.isSafeInteger(revisionFloor)||revisionFloor<0||revisionFloor>=Number.MAX_SAFE_INTEGER)throw Error("INVALID_REVISION_FLOOR");
 return transaction(db,()=>{
  requireClock(at);requirePermission(actorFromDb(db,actorId),"analytics.read",storeId);
  const store=db.prepare("SELECT timezone FROM stores WHERE id=?").get(storeId);
  if(!store)throw Error("STORE_NOT_FOUND");
  const asOf=businessDay(at,store.timezone);
  const snapshot=readStockModel(db,{storeId,asOf,at});
  const evidence=publishedCampaignEvidence(db,storeId,store.timezone);
  for(const row of snapshot.rows)row.offer=publishedOfferForRow(db,{row,storeId,asOf,at,evidence});
  const contentHash=createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
  const prior=db.prepare("SELECT * FROM stock_export_revisions WHERE store_id=? ORDER BY revision DESC LIMIT 1").get(storeId);
  snapshot.revision=prior?.content_hash===contentHash&&prior.revision>revisionFloor?prior.revision:Math.max(prior?.revision??0,revisionFloor)+1;
  if(prior?.revision!==snapshot.revision)db.prepare("INSERT INTO stock_export_revisions VALUES(?,?,?,?)").run(storeId,snapshot.revision,contentHash,at);
  const json=JSON.stringify(snapshot);
  return {snapshot,json,sha256:createHash("sha256").update(json).digest("hex"),csv:stockSnapshotCsv(snapshot)};
 });
}
