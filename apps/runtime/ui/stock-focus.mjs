// Display-only filters. A focused lot never substitutes for service-layer authorization.
// An EAN may identify many batches, so exact lot selection and product search are separate.
export const stockScreens = new Set(["stock", "count", "move", "hold"]);

export function visibleStockRows(rows, { lot = "", q = "" } = {}) {
  if (lot) return rows.filter(row => row.lotId === lot);
  const term = q.trim().toLocaleLowerCase();
  if (!term) return rows;
  return rows.filter(row => [row.nameDe, row.nameTr, row.gtin, row.internalCode, row.batchCode]
    .some(value => String(value ?? "").toLocaleLowerCase().includes(term)));
}

export function taskStockTarget(task, rows) {
  if (["review_hold", "date_review", "expiry_check", "putaway"].includes(task.kind)) {
    const row = rows.find(item => item.lotId === task.targetId);
    return row ? { row, lot: row.lotId } : {};
  }
  if (task.kind === "replenish") {
    const row = rows.find(item => item.productId === task.productId);
    // Replenishment is a product-level task: do not arbitrarily select a batch.
    return row ? { row, q: row.gtin ?? row.internalCode ?? "" } : {};
  }
  return {};
}
