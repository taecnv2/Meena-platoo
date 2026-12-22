import { addDays, businessDate } from '../common/utils/business-date.util';

/** A summary that is later than this is stale: skip it rather than send last night's at noon. */
const LATEST_MS = 10 * 60 * 60 * 1000;

export interface DueSlot {
  /** The day this send belongs to; claimed once. */
  slotDate: string;
  /** The day the summary is about: an evening send covers the same day, a morning one yesterday. */
  reportDate: string;
}

/**
 * The send that should have happened by now, if any. The host may have been asleep at the exact
 * minute, so a send counts as due until it is stale -- also past midnight for the 22:30 one.
 */
export function dueSlot(now: Date, sendTime: string): DueSlot | null {
  const today = businessDate(now);
  for (const slotDate of [today, addDays(today, -1)]) {
    const lateness =
      now.getTime() - Date.parse(`${slotDate}T${sendTime}:00+07:00`);
    if (lateness >= 0 && lateness <= LATEST_MS) {
      return { slotDate, reportDate: reportDateFor(slotDate, sendTime) };
    }
  }
  return null;
}

export function reportDateFor(slotDate: string, sendTime: string): string {
  return Number(sendTime.slice(0, 2)) >= 17 ? slotDate : addDays(slotDate, -1);
}
