// Physical stock and sales eligibility / Satılabilir stok / Verkaufsbestand.
import { lotDateState } from "./lot-date.mjs";
import { requireQuantity } from "./quantity.mjs";
export function stockAvailability(lot, asOf) {
  const physical = requireQuantity(lot.qty);
  const held = requireQuantity(lot.heldQty ?? 0);
  if (held > physical) throw Error("INVALID_HELD_QUANTITY");
  const {state,daysLeft} = lotDateState(lot,asOf);
  const free = physical-held;
  return {physical,held,available:state==="available"?free:0,
    blocked:state==="blocked"?free:0,review:state==="review"?free:0,state,daysLeft};
}
