// Display-only filters. A focused lot never substitutes for service-layer authorization.
// An EAN may identify many batches, so exact lot selection and product search are separate.
import { decodeScan, gtinKey } from "../../../packages/domain/barcode.mjs";

export const stockScreens = new Set(["stock", "count", "move", "hold"]);
export const lotScreens = new Set([...stockScreens, "disposition", "campaigns"]);

/** Interpret recognized barcode metadata as a display filter, never physical evidence. */
export function searchStock(rows, q = "") {
  const term = q.trim();
  if (!term) return { rows, kind: "all" };

  const scan = decodeScan(term);
  if (scan.kind === "gtin" && scan.gtin) {
    const matches = rows.filter(row => {
      if (gtinKey(row.gtin) !== scan.gtin) return false;
      if (scan.batch != null && row.batchCode !== scan.batch) return false;
      if (scan.dateRaw && (row.dateKind !== scan.dateKind ||
          row.expiryDate?.slice(2).replaceAll("-", "") !== scan.dateRaw)) return false;
      return true;
    });
    return { rows: matches, kind: scan.batch || scan.dateRaw ? "batch" : "barcode" };
  }
  // Never turn invalid GS1 metadata into a broad text search.
  if (/^\](?:C1|d2|Q3)/.test(term) || term.startsWith("(") ||
      ["invalid", "unsupported", "logistic", "contained", "metadata"].includes(scan.kind)) {
    const exact = scan.kind === "invalid" && /^\d+$/.test(term)
      ? rows.filter(row => row.internalCode === term) : [];
    return { rows: exact, kind: exact.length ? "internal" : "unresolved" };
  }
  const internal = rows.filter(row => row.internalCode === term);
  if (internal.length) return { rows: internal, kind: "internal" };

  const folded = term.toLocaleLowerCase();
  return { kind: "text", rows: rows.filter(row =>
    [row.nameDe, row.nameTr, row.gtin, row.internalCode, row.batchCode]
      .some(value => String(value ?? "").toLocaleLowerCase().includes(folded))) };
}

export function visibleStockRows(rows, { lot = "", q = "" } = {}) {
  if (lot) return rows.filter(row => row.lotId === lot);
  return searchStock(rows, q).rows;
}

// Build once per page; avoid repeated linear scans for each task.
export function stockTargetIndex(rows) {
  const byLot=new Map(),byProduct=new Map();
  for(const row of rows){
    byLot.set(row.lotId,row);
    if(!byProduct.has(row.productId))byProduct.set(row.productId,row);
  }
  return {byLot,byProduct};
}
export function taskStockTarget(task, rowsOrIndex) {
  const index=Array.isArray(rowsOrIndex)?stockTargetIndex(rowsOrIndex):rowsOrIndex;
  if (["review_hold", "date_review", "expiry_check", "putaway"].includes(task.kind)) {
    const row = index.byLot.get(task.targetId);
    return row ? { row, lot: row.lotId } : {};
  }
  if (task.kind === "replenish") {
    const row = index.byProduct.get(task.productId);
    return row ? { row, q: row.gtin ?? row.internalCode ?? "" } : {};
  }
  return {};
}
