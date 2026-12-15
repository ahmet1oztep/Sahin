import test from "node:test";
import assert from "node:assert/strict";
import { visibleStockRows, taskStockTarget, searchStock } from "../apps/runtime/ui/stock-focus.mjs";
const rows = [
  {lotId:"l1",productId:"p",gtin:"4006381333931",batchCode:"A"},
  {lotId:"l2",productId:"p",gtin:"4006381333931",batchCode:"B"}
];
test("batch tasks focus the exact batch even if several batches share one barcode", () => {
  const target = taskStockTarget({kind:"putaway",targetId:"l2"},rows);
  assert.equal(target.lot,"l2");
  assert.deepEqual(visibleStockRows(rows,target),[rows[1]]);
  assert.deepEqual(visibleStockRows(rows,{lot:"missing"}),[]);
});
test("product replenishment does not select an arbitrary batch", () => {
  const target = taskStockTarget({kind:"replenish",productId:"p",targetId:"shelf:p"},rows);
  assert.equal(target.lot,undefined);
  assert.deepEqual(visibleStockRows(rows,target),rows);
  assert.deepEqual(taskStockTarget({kind:"receipt_review",targetId:"l1"},rows),{});
});

test("canonical EAN and GS1 batch scans never broaden to other lots",()=>{
 const dated=rows.map((r,i)=>({...r,dateKind:"USE",expiryDate:i?"2026-12-18":"2026-12-17"}));
 assert.deepEqual(searchStock(dated,"04006381333931").rows,dated);
 assert.deepEqual(searchStock(dated,"(01)04006381333931(10)B(17)261218").rows,[dated[1]]);
 assert.deepEqual(searchStock(dated,"(01)04006381333931(10)B(17)261217").rows,[]);
 assert.equal(searchStock(dated,"(01)04006381333930").kind,"unresolved");
 assert.deepEqual(searchStock(dated,"(01)04006381333930").rows,[]);
 assert.deepEqual(searchStock(dated,"4006381333930").rows,[]);
});
