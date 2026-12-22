import { daysBetween } from './calendarDate'

/** Monday first, the same order as `usageByWeekday` from the API. */
export const WEEKDAY_NAMES = ['จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์', 'อาทิตย์']
export const WEEKDAY_SHORT = ['จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.', 'อา.']

/** A Monday; every weekday is counted from it. */
const A_MONDAY = '2024-01-01'
/** Worth pointing out from a quarter above an average day. */
const BUSY_FACTOR = 1.25

/** 0 = Monday. */
export function weekdayIndex(date: string): number {
  return ((daysBetween(A_MONDAY, date) % 7) + 7) % 7
}

/** "ศ. ส. อา."; null when every day is about the same. */
export function busyWeekdays(usageByWeekday: number[]): string | null {
  const average = usageByWeekday.reduce((sum, value) => sum + value, 0) / usageByWeekday.length
  const busy = WEEKDAY_SHORT.filter((_, day) => usageByWeekday[day] >= average * BUSY_FACTOR && average > 0)
  return busy.length > 0 ? busy.join(' ') : null
}
