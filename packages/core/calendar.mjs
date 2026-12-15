// Calendar days / Takvim günleri / Kalendertage.
const DAY_MS = 86_400_000;

export function calendarDay(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const n = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(n) && new Date(n).toISOString().slice(0, 10) === value
    ? n / DAY_MS : null;
}

export function requireDay(value) {
  const day = calendarDay(value);
  if (day === null) throw Error("INVALID_DATE");
  return day;
}

export const dayIso = day => new Date(day * DAY_MS).toISOString().slice(0, 10);
