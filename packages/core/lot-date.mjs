// Stock date policy / Tarih politikası / Datumspolitik.
import { calendarDay, requireDay } from "./calendar.mjs";
export const dateKinds = Object.freeze(["MHD", "USE", "NONE", "UNKNOWN"]);

export function lotDateState(lot, asOf) {
  const today = requireDay(asOf);
  if (!dateKinds.includes(lot.dateKind)) throw Error("UNKNOWN_DATE_KIND");
  if (lot.dateKind === "NONE") {
    if (lot.expiryDate != null) throw Error("UNEXPECTED_DATE");
    return { state: "available", daysLeft: null };
  }
  if (lot.dateKind === "UNKNOWN" || lot.expiryDate == null) return { state: "review", daysLeft: null };
  const date = calendarDay(lot.expiryDate);
  if (date === null) throw Error("INVALID_DATE");
  const daysLeft = date - today;
  return { state: daysLeft >= 0 ? "available" : lot.dateKind === "USE" ? "blocked" : "review", daysLeft };
}

export function eligibleDatedLot(lot, asOf) {
  if (!lot || !Number.isSafeInteger(lot.qty) || lot.qty <= 0 || !["MHD", "USE"].includes(lot.dateKind)) return false;
  const held=lot.heldQty??0;
  return Number.isSafeInteger(held)&&held>=0&&held<lot.qty&&lotDateState(lot, asOf).state === "available";
}
