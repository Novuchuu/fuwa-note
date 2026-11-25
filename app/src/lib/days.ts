/*
 * Days are the device's local calendar days, written "YYYY-MM-DD". A new page starts at midnight.
 */

const pad = (n: number) => String(n).padStart(2, '0');

/** The local day of a moment, "2026-11-25". */
export function dayOf(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const isDay = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(toDate(s).getTime());

/** Noon on that day, so time-zone and daylight-saving shifts never move it to another date. */
export function toDate(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
}

/** "Wednesday, 25 November". */
export function longDay(day: string): string {
  const d = toDate(day);
  return `${d.toLocaleDateString('en-GB', { weekday: 'long' })}, ${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'long' })}`;
}

/** "Tue 24". */
export function shortDay(day: string): string {
  const d = toDate(day);
  return `${d.toLocaleDateString('en-GB', { weekday: 'short' })} ${d.getDate()}`;
}

/** "November", or "November 2025" when it isn't this year. */
export function monthOf(day: string, today: string): string {
  const d = toDate(day);
  const name = d.toLocaleDateString('en-GB', { month: 'long' });
  return day.slice(0, 4) === today.slice(0, 4) ? name : `${name} ${d.getFullYear()}`;
}

/** Milliseconds until the next local midnight (at least one second). */
export function untilMidnight(now = Date.now()): number {
  const d = new Date(now);
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 1);
  return Math.max(1000, next.getTime() - now);
}
