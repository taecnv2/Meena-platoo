/** How far back usage is averaged. */
export const USAGE_WINDOW_DAYS = 30;
/** Suggested minimum = this many days of average usage. */
export const SUGGESTED_MINIMUM_DAYS = 5;
export const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Days the usage average is spread over: the full window, or less when the system has only been
 * recording for a few days (dividing 3 days of use by 30 would badly understate it).
 */
export function usageSpanDays(now: Date, firstMovementAt: Date | null): number {
  if (!firstMovementAt) {
    return USAGE_WINDOW_DAYS;
  }
  const elapsed = Math.ceil(
    (now.getTime() - firstMovementAt.getTime()) / DAY_MS,
  );
  return Math.min(USAGE_WINDOW_DAYS, Math.max(1, elapsed));
}

/** Whole days the stock will last at the average rate; null when nothing was used. */
export function daysLeft(
  totalQuantity: number,
  averageDailyUsage: number,
): number | null {
  if (averageDailyUsage <= 0) {
    return null;
  }
  return Math.floor(Math.max(0, totalQuantity) / averageDailyUsage);
}

/** Rounded up to a whole unit so staff get a number they would actually type. */
export function suggestedMinimum(averageDailyUsage: number): number | null {
  if (averageDailyUsage <= 0) {
    return null;
  }
  const raw = averageDailyUsage * SUGGESTED_MINIMUM_DAYS;
  return raw < 1 ? Math.ceil(raw * 10) / 10 : Math.ceil(raw);
}
