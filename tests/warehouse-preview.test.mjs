import test from "node:test";
import assert from "node:assert/strict";
import {warehousePreview,tasks,demoLots} from "../apps/preview/warehouse-model.mjs";
import worker from "../apps/preview/worker.mjs";
const f=o=>new URLSearchParams(o);
test("warehouse preview uses existing barcode, count and receipt plans without mutation",()=>{
 const before=JSON.stringify(demoLots);
 assert.equal(warehousePreview(f({action:"scan",barcode:"4000000000018"})).match.status,"matched");
 assert.equal(warehousePreview(f({action:"scan",barcode:"4000000000019"})).scan.kind,"invalid");
 assert.equal(warehousePreview(f({action:"count",lot:"A-2601",quantity:"20"})).requiresApproval,true);
 assert.equal(warehousePreview(f({action:"count",lot:"A-2601",quantity:"24"})).requiresApproval,false);
 assert.ok(warehousePreview(f({action:"count",lot:"A-2601",quantity:""})).error);
 const receipt={action:"receipt",barcode:"4000000000018",quantity:"24",batch:"DEMO-B1",date:"2026-12-24",confirmed:"yes"};
 assert.equal(warehousePreview(f(receipt)).status,"ready");
 assert.equal(warehousePreview(f({...receipt,quantity:"20"})).status,"awaiting_approval");
 assert.equal(warehousePreview(f({...receipt,date:"2026-12-14"})).status,"blocked");
 assert.equal(warehousePreview(f({...receipt,confirmed:"no"})).status,"blocked");
 assert.ok(tasks().some(x=>x.kind==="date_review"));assert.equal(JSON.stringify(demoLots),before);
});
test("warehouse route protected, bilingual, read-only demonstration",async()=>{
 const env={PREVIEW_USERNAME:"test",PREVIEW_PASSWORD:"test-only"},headers={Authorization:"Basic "+btoa("test:test-only")},base="https://example.test/warehouse";
 assert.equal((await worker.fetch(new Request(base),env)).status,401);
 for(const lang of ["tr","de"]){const r=await worker.fetch(new Request(base+"?lang="+lang,{headers}),env);assert.equal(r.status,200);const html=await r.text();assert.match(html,lang==="tr"?/Depo personeli/:/Lagermitarbeiter/);for(const id of ["tasks","scan","receipt","count","shelf","review"])assert.ok(html.includes('id="'+id+'"'));}
 assert.equal((await worker.fetch(new Request(base,{method:"POST",headers,body:"action=count"}),env)).status,403);
 const r=await worker.fetch(new Request(base,{method:"POST",headers:{...headers,Origin:"https://example.test","Content-Type":"application/x-www-form-urlencoded"},body:"action=count&lot=A-2601&quantity=20"}),env);assert.match(await r.text(),/Müdür onayı gerekir/);
 const home=await worker.fetch(new Request("https://example.test/",{headers}),env);assert.match(await home.text(),/\/warehouse\?/);
});
