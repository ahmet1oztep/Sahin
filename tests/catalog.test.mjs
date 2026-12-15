import test from "node:test";
import assert from "node:assert/strict";
import {parseCsv,previewCatalog,parsePrice} from "../packages/integration/catalog.mjs";
import worker from "../apps/preview/worker.mjs";
test("German CSV and duplicate protection",()=>{const a=previewCatalog("Artikelnummer;EAN;Bezeichnung;Verkaufspreis\nA1;00012;Milch;1,49\nA2;00012;Milch;2,50");assert.equal(a.accepted,1);assert.equal(a.rejected,1);assert.equal(a.rows[0].barcode,"00012");assert.equal(a.rows[0].priceCents,149);assert.deepEqual(a.rows[1].errors,["duplicate"]);});
test("quoted delimiters and BOM",()=>{assert.deepEqual(parseCsv('\uFEFFsku,barcode,name,price\n1,0001,"Bread, white",1.25').records[0],["1","0001","Bread, white","1.25"]);});
test("custom mapping and malformed price",()=>{const a=previewCatalog("X;Y;Z;W\n1;12;Milk;1.234,50",{externalId:"X",barcode:"Y",name:"Z",price:"W"});assert.equal(a.rejected,1);assert.equal(parsePrice("-1"),null);assert.equal(parsePrice("1,5"),150);assert.throws(()=>parseCsv('a;b\n"1;2'));});
test("mapping required",()=>assert.equal(previewCatalog("A;B\n1;2").unmapped,true));
test("import protected and dry-run",async()=>{const env={PREVIEW_USERNAME:"test",PREVIEW_PASSWORD:"test-only"},url="https://example.test/import?lang=de";assert.equal((await worker.fetch(new Request(url),env)).status,401);const auth="Basic "+btoa("test:test-only");const r=await worker.fetch(new Request(url,{headers:{Authorization:auth}}),env);assert.match(await r.text(),/Artikelstamm importieren/);const p=await worker.fetch(new Request(url,{method:"POST",headers:{Authorization:auth,Origin:"https://example.test","Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({csv:"sku;barcode;name;price\n1;12;Milk;1,49"})}),env);assert.match(await p.text(),/Gültig: 1/);});
