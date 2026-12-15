import test from "node:test";
import assert from "node:assert/strict";
import worker from "../apps/preview/worker.mjs";
import {posScan,posSale} from "../apps/preview/pos-view.mjs";
import {customerExamples,renderCustomer} from "../apps/preview/customer-view.mjs";
import {demoLots} from "../apps/preview/warehouse-model.mjs";
import {offer} from "../apps/preview/domain.mjs";
test("POS resolves products, requires physical batch and refuses mismatch/restricted/insufficient sales",()=>{
 const before=JSON.stringify(demoLots),f=o=>new URLSearchParams(o),barcode=demoLots[0].barcode;
 assert.equal(posScan(barcode).rows.length,2);
 assert.equal(posScan("4000000000019").rows.length,0);
 assert.equal(posSale(f({barcode,lot:"A-2601",quantity:"2"})).lot.stock,22);
 assert.equal(posSale(f({barcode,lot:"A-2601",quantity:"999"})).error,"insufficient");
 assert.equal(posSale(f({barcode,lot:"B-2601",quantity:"1"})).error,"barcode");
 const blocked=demoLots.find(l=>l.id==="E-2601");
 assert.equal(posSale(f({barcode:blocked.barcode,lot:blocked.id,quantity:"1"})).error,"restricted");
 assert.equal(JSON.stringify(demoLots),before);
});
test("customer demo only projects eligible offer examples, no internal IDs or actor data",()=>{
 const items=customerExamples();assert.ok(items.length);assert.equal(items.length,demoLots.filter(l=>offer(l)).length);
 assert.ok(items.every(o=>o.priceCents<o.basePriceCents&&!Object.hasOwn(o,"id")&&!Object.hasOwn(o,"stock")));
 assert.equal(customerExamples("not found").length,0);
});
test("role routes are authenticated, independent defaults, POS POST protected, customer read-only",async()=>{
 const env={PREVIEW_USERNAME:"test",PREVIEW_PASSWORD:"test-only"},headers={Authorization:"Basic "+btoa("test:test-only")},base="https://example.test";
 for(const route of ["/pos","/customer"]){assert.equal((await worker.fetch(new Request(base+route),env)).status,401);for(const lang of ["tr","de"]){const r=await worker.fetch(new Request(base+route+"?lang="+lang,{headers}),env);assert.equal(r.status,200);assert.match(await r.text(),route==="/pos"?/data-theme="midnight"/:/data-theme="emerald"/);}}
 const p=await worker.fetch(new Request(base+"/pos?barcode="+demoLots[0].barcode,{headers}),env);const html=await p.text();assert.match(html,/A-2601/);assert.match(html,/A-2602/);
 const body="barcode="+demoLots[0].barcode+"&lot=A-2601&quantity=2";
 assert.equal((await worker.fetch(new Request(base+"/pos",{method:"POST",headers,body}),env)).status,403);
 const result=await worker.fetch(new Request(base+"/pos",{method:"POST",headers:{...headers,Origin:base,"Content-Type":"application/x-www-form-urlencoded"},body}),env);assert.match(await result.text(),/Örnek kalan stok: 22/);
 assert.equal((await worker.fetch(new Request(base+"/customer",{method:"POST",headers}),env)).status,405);
});

test("customer merchandising remains data-derived and searchable in both languages",()=>{
 const all=customerExamples();assert.ok(all.length);
 assert.ok(all.every(o=>o.category&&o.kind));
 const dairy=all.filter(o=>o.category==="dairy");
 assert.deepEqual(customerExamples("Süt ürünleri"),dairy);
 assert.deepEqual(customerExamples("Milchprodukte"),dairy);
 const html=renderCustomer({lang:"tr"});
 assert.match(html,/class="market-feature"/);
 assert.match(html,/class="category-nav"/);
 assert.match(html,/class="price-lockup"/);
 assert.match(html,/Temsili görsel/);
 assert.match(html,/Fiyatlar örnektir/);
 assert.doesNotMatch(html,/class="hero-mark"/);
 assert.equal((html.match(/class="offer-card"/g)||[]).length,all.length);
 const hostile=renderCustomer({q:'"><script>alert(1)</script>'});
 assert.doesNotMatch(hostile,/<script>alert/);
 assert.match(hostile,/Tüm fırsatlara dön/);
});
