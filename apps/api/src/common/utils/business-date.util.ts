/** Calendar dates are 'YYYY-MM-DD' strings in restaurant time: they compare as text and never shift with the server's timezone. */
export const BUSINESS_TIME_ZONE = 'Asia/Bangkok';
const DAY_MS = 24 * 60 * 60 * 1000;

export function businessDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: BUSINESS_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

export function businessHour(now: Date = new Date()): number {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: BUSINESS_TIME_ZONE,
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(now),
  );
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from `from` to `to`; negative when `to` is already past. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);
}

export function isCalendarDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    addDays(value, 0) === value
  );
}

/** The moment a business day begins, for querying timestamps. */
export function startOfBusinessDate(date: string): Date {
  return new Date(`${date}T00:00:00+07:00`);
}

/** The last millisecond of a business day. */
export function endOfBusinessDate(date: string): Date {
  return new Date(startOfBusinessDate(date).getTime() + DAY_MS - 1);
}

/** Monday of the week `date` is in. */
export function startOfBusinessWeek(date: string): string {
  const daysSinceMonday = (new Date(Date.parse(date)).getUTCDay() + 6) % 7;
  return addDays(date, -daysSinceMonday);
}

/** The year in document codes such as PO-2026-0001. */
export function businessYear(now: Date = new Date()): string {
  return businessDate(now).slice(0, 4);
}

/** First day of the month `offset` months away from `date`'s month. */
export function firstOfMonth(date: string, offset = 0): string {
  const [year, month] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1 + offset, 1))
    .toISOString()
    .slice(0, 10);
}
