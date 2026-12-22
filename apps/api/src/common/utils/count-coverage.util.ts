import { addDays, businessDate, businessHour } from './business-date.util';

/** A stock count from this hour on is taken as "after today's sales". */
export const EVENING_COUNT_HOUR = 17;

/**
 * The last sales day already reflected in a stock count. Counted in the evening: that day's sales
 * are gone from the shelf. Counted in the morning (or past midnight): only up to the day before.
 */
export function lastSalesDayCounted(countedAt: Date): string {
  const date = businessDate(countedAt);
  return businessHour(countedAt) >= EVENING_COUNT_HOUR
    ? date
    : addDays(date, -1);
}
