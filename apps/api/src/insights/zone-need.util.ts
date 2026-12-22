import { roundQuantity } from '../ingredients/unit-conversion.util';
import {
  daysCovered,
  forecastUsage,
  type WeekdayPattern,
} from '../inventory/usage-forecast.util';

/** Shown to staff when the zone would run out within this many days. */
export const LOW_ZONE_DAYS = 2;

export interface ZoneNeedInput {
  usableQuantity: number;
  dailyUsage: number;
  /** Which weekdays use more; null spreads the use evenly. */
  pattern: WeekdayPattern | null;
  today: string;
  /** What this zone should keep at least; 0 = not set. */
  minimumStock: number;
}

export interface ZoneNeed {
  /** null when the zone has no usage history to judge by. */
  daysLeft: number | null;
  /** Fills the zone up for LOW_ZONE_DAYS and over its minimum; null when there is nothing to base it on. */
  suggestedQuantity: number | null;
}

/**
 * Is a zone about to run out? It is when it reached its own minimum, or when it won't last
 * LOW_ZONE_DAYS at the rate it uses the item. Returns null when it is fine.
 */
export function zoneNeed(input: ZoneNeedInput): ZoneNeed | null {
  const { usableQuantity, dailyUsage, pattern, today, minimumStock } = input;
  const isBelowMinimum = minimumStock > 0 && usableQuantity <= minimumStock;
  const daysLeft = daysCovered(usableQuantity, dailyUsage, pattern, today);
  const isRunningOut =
    daysLeft === null ? usableQuantity <= 0 : daysLeft <= LOW_ZONE_DAYS;
  if (!isBelowMinimum && !isRunningOut) {
    return null;
  }
  const daily = Math.max(0, dailyUsage);
  const target = Math.max(
    forecastUsage(daily, pattern, today, LOW_ZONE_DAYS),
    // Filled exactly to the minimum it would be low again at once.
    minimumStock > 0 ? minimumStock + daily : 0,
  );
  const wanted = Math.max(daily, target - usableQuantity);
  return {
    daysLeft: daysLeft === null ? null : Math.round(daysLeft * 10) / 10,
    suggestedQuantity:
      wanted <= 0
        ? null
        : wanted < 1
          ? roundQuantity(wanted)
          : Math.ceil(roundQuantity(wanted)),
  };
}
