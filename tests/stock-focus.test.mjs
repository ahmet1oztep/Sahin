import test from "node:test";
import assert from "node:assert/strict";
import { visibleStockRows, taskStockTarget } from "../apps/runtime/ui/stock-focus.mjs";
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
