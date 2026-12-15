// Ordered prototype schema loader (Node SQLite).
import { readFileSync } from "node:fs";
const files=JSON.parse(readFileSync(new URL("schema-files.json",import.meta.url),"utf8"));
export function loadSchema(db){
 for(const file of files)db.exec(readFileSync(new URL(file,import.meta.url),"utf8"));
}
