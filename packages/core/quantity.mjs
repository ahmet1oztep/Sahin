// Integer quantities / Tam sayı miktar / Ganzzahlige Mengen.
export const nonNegativeInteger = n => Number.isSafeInteger(n) && n >= 0;
export const positiveInteger = n => Number.isSafeInteger(n) && n > 0;
export function requireQuantity(n, name = "quantity") {
  if (!nonNegativeInteger(n)) throw Error("Invalid " + name);
  return n;
}
export const round2 = n => Math.round(n * 100) / 100;
