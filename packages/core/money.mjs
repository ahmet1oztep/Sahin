// EUR cents, VAT basis points / Avro sent / Eurocent.
import { nonNegativeInteger, requireQuantity } from "./quantity.mjs";
export function discountedCents(base, percent) {
  requireQuantity(base, "price");
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) throw Error("INVALID_DISCOUNT");
  return Math.round(base * (100 - percent) / 100);
}
export function netCents(gross, vatBasisPoints) {
  requireQuantity(gross, "gross price");
  return nonNegativeInteger(vatBasisPoints)
    ? Math.round(gross * 10000 / (10000 + vatBasisPoints)) : null;
}
