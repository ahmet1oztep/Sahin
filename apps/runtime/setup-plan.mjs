// GUI and CLI share the same validation and atomic provisioning engine.
// This adapter accepts paths, not embedded private key material. Never logs the plan.
import { randomUUID } from "node:crypto";
import { provision, readTsv, columns } from "./setup.mjs";

export function provisionFromInstaller(kind, dir, input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw Error("INVALID_PLAN");
  const { masterFiles = {}, personnel = [], ...plan } = input;
  if (kind === "local") {
    for (const key of Object.keys(columns)) {
      if (masterFiles[key] && typeof masterFiles[key] !== "string") throw Error("INVALID_MASTER_PATH");
      plan[key] = readTsv(masterFiles[key] || "", columns[key]);
    }
    if(plan.defaultShelf===true&&!plan.locations.length)plan.locations.push({code:"S1",kind:"shelf"});
    if(!Array.isArray(personnel)||personnel.length>100)throw Error("INVALID_STAFF");
    if(plan.training===true)plan.staff.push(
      {id:"training-cashier",role:"cashier",name:"Kasa",pin:"012346"},
      {id:"training-warehouse",role:"warehouse",name:"Depo",pin:"012347"}
    );
    plan.staff.push(...personnel.map(p=>({id:randomUUID(),role:p?.role,name:p?.name,pin:p?.pin})));
  }
  return provision(kind, dir, plan);
}
