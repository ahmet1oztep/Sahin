// Offline update preflight: never creates/migrates a database or starts a listener.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
const [kind, dir, expected, evidenceVersion="1",passwordAuth="2"] = process.argv.slice(2);
try {
  if (!["local","central"].includes(kind) || expected !== "2" || !["0","1"].includes(evidenceVersion)) throw Error("UPDATE_SCHEMA_UNSUPPORTED");
  if (existsSync(join(dir,"runtime.lock"))) throw Error("RUNTIME_LOCK_REVIEW");
  const config = JSON.parse(readFileSync(join(dir,"config.json"),"utf8"));
  if(kind==="local"&&config.credentials?.some(c=>c.password&&(passwordAuth==="0"||passwordAuth==="1"&&c.password.kind==="pin")))throw Error("PASSWORD_AUTH_DOWNGRADE_BLOCKED");
  if (config.recoveryPending) throw Error("RECOVERY_PENDING");
  const path = join(dir,kind+".sqlite");
  if (!existsSync(path)) throw Error("DATABASE_MISSING");
  const db = new DatabaseSync(path,{readOnly:true});
  try {
    if (db.prepare("PRAGMA user_version").get().user_version !== Number(expected)) throw Error("UPDATE_SCHEMA_MISMATCH");
    // The candidate may have the same SQLite schema but an older JSON document contract.
    if(kind==="local"&&evidenceVersion==="0"&&db.prepare("SELECT 1 FROM pos_events e, json_each(e.payload_json, '$.lines') l WHERE json_type(l.value, '$.grossLineCents') IS NOT NULL OR json_type(l.value, '$.discountLineCents') IS NOT NULL LIMIT 1").get())throw Error("POS_EVIDENCE_DOWNGRADE_BLOCKED");
    if (db.prepare("PRAGMA quick_check").get().quick_check !== "ok" || db.prepare("PRAGMA foreign_key_check").all().length)
      throw Error("DATABASE_CHECK_FAILED");
  } finally { db.close(); }
  // Load the actual entry dependencies without starting services or making stock changes.
  await import("./local-server.mjs");
  await import("./central-server.mjs");
  console.log("UPDATE_CHECK_OK");
} catch(error) {
  const code=String(error.message);
  console.error(/^[A-Z0-9_]+$/.test(code)?code:"UPDATE_CHECK_FAILED");
  process.exitCode=1;
}
