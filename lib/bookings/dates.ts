// Date helpers for bookings. All tour dates and times are Sri Lanka time (UTC+5:30, no
// daylight saving). Pure: safe on the client.

export const TOUR_TIME_ZONE_OFFSET = '+05:30';
const OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

/** Today's date in Sri Lanka as YYYY-MM-DD. */
export function colomboToday(now: number = Date.now()): string {
  return new Date(now + OFFSET_MS).toISOString().slice(0, 10);
}

/** Adds calendar months to a YYYY-MM-DD date, clamping the day (e.g. 31 Aug + 6 → 28/29 Feb). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

/** Whether `value` is a real YYYY-MM-DD calendar date. */
export function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

/** Whether `value` is a 24-hour HH:MM time. */
export function isTime(value: string): boolean {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/**
 * The tour start as ms since epoch, from a YYYY-MM-DD date and an optional HH:MM time
 * in Sri Lanka time. Without a time it uses 00:00, which gives the earliest (strictest) cutoff.
 * Returns NaN for malformed input.
 */
export function tourStartMs(tourDate: string, confirmedTime: string | null): number {
  const time = confirmedTime ?? '00:00';
  if (!isCalendarDate(tourDate) || !isTime(time)) return NaN;
  return Date.parse(`${tourDate}T${time}:00${TOUR_TIME_ZONE_OFFSET}`);
}
