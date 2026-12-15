// Offline update preflight: never creates/migrates a database or starts a listener.
import { DatabaseSync } from "node:sqlite";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
const [kind, dir, expected] = process.argv.slice(2);
try {
  if (!["local","central"].includes(kind) || expected !== "2") throw Error("UPDATE_SCHEMA_UNSUPPORTED");
  if (existsSync(join(dir,"runtime.lock"))) throw Error("RUNTIME_LOCK_REVIEW");
  const config = JSON.parse(readFileSync(join(dir,"config.json"),"utf8"));
  if (config.recoveryPending) throw Error("RECOVERY_PENDING");
  const path = join(dir,kind+".sqlite");
  if (!existsSync(path)) throw Error("DATABASE_MISSING");
  const db = new DatabaseSync(path,{readOnly:true});
  try {
    if (db.prepare("PRAGMA user_version").get().user_version !== Number(expected)) throw Error("UPDATE_SCHEMA_MISMATCH");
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
