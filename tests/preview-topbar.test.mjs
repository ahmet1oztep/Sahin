import {renderPos} from "../apps/preview/pos-view.mjs";
import {renderCustomer} from "../apps/preview/customer-view.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../apps/preview/worker.mjs";
import {render} from "../apps/preview/view.mjs";
import {renderWarehouse} from "../apps/preview/warehouse-view.mjs";
import {renderImport} from "../apps/preview/import-view.mjs";
import {designs,themes} from "../apps/preview/designs.mjs";
test("all existing preview surfaces have logo, live clock, flags and independent development controls",()=>{
 for(const view of [render,renderWarehouse,renderImport,renderPos,renderCustomer])for(const lang of ["tr","de"])for(const design of Object.keys(designs))for(const theme of Object.keys(themes)){
  const html=view({lang,design,theme});
  assert.ok(html.includes('data-design="'+design+'" data-theme="'+theme+'"'));
  assert.match(html,/<header[^>]*preview-topbar[^>]*>/);
  for(const token of ['class="brand-logo"','data-preview-clock','src="/preview-ui.js"','class="flag"','fan-design','fan-theme'])assert.ok(html.includes(token),token);
  assert.equal((html.match(/class="fan-item"/g)||[]).length,11);
 }
 assert.match(render({lang:"de",design:"focus",theme:"midnight"}),/href="\/warehouse\?lang=de"/);
 assert.match(renderWarehouse({lang:"tr",design:"classic",theme:"nordic"}),/href="\/\?lang=tr"/);
 assert.match(renderImport({lang:"de",design:"compact",theme:"graphite"}),/href="\/\?lang=de"/);
});
test("clock and per-route preferences script is authenticated, same origin and no inline scripts",async()=>{
 const env={PREVIEW_USERNAME:"test",PREVIEW_PASSWORD:"test-only"},headers={Authorization:"Basic "+btoa("test:test-only")};
 const url="https://example.test/preview-ui.js";
 assert.equal((await worker.fetch(new Request(url),env)).status,401);
 const r=await worker.fetch(new Request(url,{headers}),env);assert.equal(r.status,200);
 assert.match(r.headers.get("Content-Type"),/javascript/);
 assert.match(r.headers.get("Content-Security-Policy"),/script-src 'self'/);
 const s=await r.text();assert.match(s,/sessionStorage/);assert.match(s,/u.pathname/);assert.match(s,/setInterval/);
 assert.doesNotThrow(()=>new Function(s));
});
