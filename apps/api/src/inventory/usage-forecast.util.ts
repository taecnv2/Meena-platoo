import {
  addDays,
  startOfBusinessWeek,
  daysBetween,
} from '../common/utils/business-date.util';
import { roundQuantity } from '../ingredients/unit-conversion.util';

/** Whole weeks of history behind a pattern: enough to see a habit, recent enough to be true. */
export const PATTERN_WEEKS = 8;
const MIN_PATTERN_WEEKS = 4;
/** Goods taken out once a week in bulk say nothing about when they are really used. */
const MIN_USED_DAYS_PER_WEEK = 3;
const DAYS_PER_WEEK = 7;
/** A zone's minimum should carry it through this many of its busiest days. */
const ZONE_MINIMUM_DAYS = 2;

/** How each weekday compares with an average day (1 = average, 2 = twice as much), Monday first. */
export type WeekdayPattern = number[];

/** 0 = Monday. */
export function weekdayIndex(date: string): number {
  return daysBetween(startOfBusinessWeek(date), date);
}

/**
 * The whole weeks up to and including yesterday (today is not over yet); null while the system
 * has recorded too little to tell weekdays apart.
 */
export function patternWindow(
  today: string,
  firstMovementOn: string | null,
): { from: string; to: string; weeks: number } | null {
  if (!firstMovementOn) {
    return null;
  }
  // The first day may have started in the evening, so counting begins the day after.
  const recorded = daysBetween(firstMovementOn, today) - 1;
  const weeks = Math.min(PATTERN_WEEKS, Math.floor(recorded / DAYS_PER_WEEK));
  return weeks >= MIN_PATTERN_WEEKS
    ? {
        from: addDays(today, -weeks * DAYS_PER_WEEK),
        to: addDays(today, -1),
        weeks,
      }
    : null;
}

/** Null when the item isn't used often enough; the caller then spreads its use evenly. */
export function weekdayPattern(
  usedByDate: Map<string, number>,
  window: { from: string; to: string; weeks: number },
): WeekdayPattern | null {
  const totals = Array<number>(DAYS_PER_WEEK).fill(0);
  let usedDays = 0;
  for (const [date, quantity] of usedByDate) {
    if (date < window.from || date > window.to || quantity <= 0) {
      continue;
    }
    usedDays += 1;
    totals[weekdayIndex(date)] += quantity;
  }
  if (usedDays < window.weeks * MIN_USED_DAYS_PER_WEEK) {
    return null;
  }
  // Every weekday occurs equally often in whole weeks, so totals compare directly.
  const average = totals.reduce((sum, row) => sum + row, 0) / DAYS_PER_WEEK;
  return totals.map((total) => total / average);
}

function usageOn(
  date: string,
  dailyUsage: number,
  pattern: WeekdayPattern | null,
): number {
  return pattern ? dailyUsage * pattern[weekdayIndex(date)] : dailyUsage;
}

/** Expected use over `days` days, the first being `from`. */
export function forecastUsage(
  dailyUsage: number,
  pattern: WeekdayPattern | null,
  from: string,
  days: number,
): number {
  let total = 0;
  for (let day = 0; day < days; day += 1) {
    total += usageOn(addDays(from, day), dailyUsage, pattern);
  }
  return roundQuantity(total);
}

/** How many days `quantity` lasts from `from` on, fractions included; null without any use. */
export function daysCovered(
  quantity: number,
  dailyUsage: number,
  pattern: WeekdayPattern | null,
  from: string,
): number | null {
  if (dailyUsage <= 0) {
    return null;
  }
  if (quantity <= 0) {
    return 0;
  }
  if (!pattern) {
    return roundQuantity(quantity / dailyUsage);
  }
  const perWeek = dailyUsage * DAYS_PER_WEEK;
  const weeks = Math.floor(roundQuantity(quantity / perWeek));
  let left = quantity - weeks * perWeek;
  for (let day = 0; day < DAYS_PER_WEEK; day += 1) {
    const use = usageOn(addDays(from, day), dailyUsage, pattern);
    if (left < use) {
      return roundQuantity(
        weeks * DAYS_PER_WEEK + day + Math.max(0, left) / use,
      );
    }
    left -= use;
  }
  return (weeks + 1) * DAYS_PER_WEEK;
}

/** Expected use of each weekday, Monday first; null without a pattern. */
export function usageByWeekday(
  dailyUsage: number,
  pattern: WeekdayPattern | null,
): number[] | null {
  return pattern && dailyUsage > 0
    ? pattern.map((factor) => roundQuantity(dailyUsage * factor))
    : null;
}

/** Enough for the two busiest days in a row, rounded up to a number staff would type. */
export function suggestedZoneMinimum(
  dailyUsage: number,
  pattern: WeekdayPattern | null,
): number | null {
  if (dailyUsage <= 0) {
    return null;
  }
  const busiest = pattern
    ? Math.max(
        ...pattern.map(
          (factor, day) => factor + pattern[(day + 1) % DAYS_PER_WEEK],
        ),
      )
    : ZONE_MINIMUM_DAYS;
  const wanted = roundQuantity(dailyUsage * busiest);
  return wanted < 1 ? Math.ceil(wanted * 10) / 10 : Math.ceil(wanted);
}
