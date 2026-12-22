import { formatDate } from './format'

/** Calendar dates are 'YYYY-MM-DD' strings in restaurant (Bangkok) time, the same as in the API. */
const DAY_MS = 24 * 60 * 60 * 1000

export function toCalendarDate(value: Date): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Bangkok',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(value)
}

export function today(): string {
  return toCalendarDate(new Date())
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10)
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS)
}

export function formatCalendarDate(date: string): string {
  return formatDate(date, { timeZone: 'UTC' })
}

/** "24 ธ.ค." for tight spaces. */
export function formatShortDate(value: string | Date): string {
  return new Intl.DateTimeFormat('th-TH', { day: 'numeric', month: 'short', timeZone: 'Asia/Bangkok' }).format(new Date(value))
}

/** "22 ธ.ค. 10:30" for lists of recent events. */
export function formatShortDateTime(value: string | Date): string {
  const time = new Intl.DateTimeFormat('th-TH', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Bangkok' })
  return `${formatShortDate(value)} ${time.format(new Date(value))}`
}

/** "1-22 ธ.ค. 2569", or both dates in full when they are in different months. */
export function formatPeriod(from: string, to: string): string {
  if (from === to) {
    return formatCalendarDate(to)
  }
  return from.slice(0, 7) === to.slice(0, 7)
    ? `${Number(from.slice(8))}-${formatDate(to, { timeZone: 'UTC', day: 'numeric' })}`
    : `${formatCalendarDate(from)} - ${formatCalendarDate(to)}`
}
