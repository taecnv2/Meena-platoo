import { roundQuantity } from '../ingredients/unit-conversion.util';

/** Shown to staff when the zone would run out within this many days. */
export const LOW_ZONE_DAYS = 2;

export interface ZoneNeed {
  /** null when the zone has no usage history to judge by. */
  daysLeft: number | null;
  /** Enough for LOW_ZONE_DAYS more days; null when there is nothing to base it on. */
  suggestedQuantity: number | null;
}

/**
 * Is a zone about to run out? Minimums are set for the whole restaurant, so a single zone is
 * judged by how fast it uses the item. Returns null when it is fine.
 */
export function zoneNeed(
  usableQuantity: number,
  dailyUsage: number,
): ZoneNeed | null {
  if (dailyUsage <= 0) {
    return usableQuantity <= 0
      ? { daysLeft: null, suggestedQuantity: null }
      : null;
  }
  const daysLeft = usableQuantity / dailyUsage;
  if (daysLeft > LOW_ZONE_DAYS) {
    return null;
  }
  const missing = dailyUsage * LOW_ZONE_DAYS - usableQuantity;
  const wanted = Math.max(dailyUsage, missing);
  return {
    daysLeft: Math.round(daysLeft * 10) / 10,
    suggestedQuantity: wanted < 1 ? roundQuantity(wanted) : Math.ceil(wanted),
  };
}
