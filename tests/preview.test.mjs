import test from "node:test";
import assert from "node:assert/strict";
import {offer,lots} from "../apps/preview/domain.mjs";
import worker from "../apps/preview/worker.mjs";
test("expired and empty lots never offered",()=>{assert.equal(offer(lots[4]),null);assert.equal(offer(lots[5]),null)});
test("different lots of same barcode have independent discounts",()=>{assert.equal(offer(lots[0]).price,30);assert.equal(offer(lots[1]).price,36)});
test("preview fails closed",async()=>{assert.equal((await worker.fetch(new Request("https://example.test"),{})).status,503);const env={PREVIEW_USERNAME:"test",PREVIEW_PASSWORD:"test-only"};assert.equal((await worker.fetch(new Request("https://example.test"),env)).status,401);assert.equal((await worker.fetch(new Request("https://example.test",{headers:{Authorization:"Basic "+btoa("test:bad")}}),env)).status,401);const r=await worker.fetch(new Request("https://example.test",{headers:{Authorization:"Basic "+btoa("test:test-only")}}),env);assert.equal(r.status,200);assert.match(await r.text(),/Market yönetim paneli/);});
