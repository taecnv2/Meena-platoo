import { roundQuantity } from '../ingredients/unit-conversion.util';

export interface AllocatableLot {
  id: string;
  expiresOn: string;
  quantity: number;
}

/**
 * USE: goods someone will eat -- undated (older) stock, then soonest expiry; expired is refused.
 * CORRECT: a count or adjustment found less -- same order, expired last.
 * DISCARD: thrown away -- the named lot, then expired, undated, soonest expiry.
 */
export type LotTakeMode = 'USE' | 'CORRECT' | 'DISCARD';

export interface LotAllocation {
  takes: Array<{ lotId: string; quantity: number }>;
  undated: number;
  /** What couldn't be covered without touching expired goods (USE only). */
  missing: number;
}

export function allocateLots(input: {
  lots: AllocatableLot[];
  /** ZoneStock quantity before the removal. */
  onHand: number;
  quantity: number;
  mode: LotTakeMode;
  today: string;
  preferredLotId?: string | null;
}): LotAllocation {
  const { mode, today, preferredLotId } = input;
  const lots = [...input.lots].sort((a, b) =>
    a.expiresOn.localeCompare(b.expiresOn),
  );
  const preferred = lots.filter((lot) => lot.id === preferredLotId);
  const others = lots.filter((lot) => lot.id !== preferredLotId);
  const expired = others.filter((lot) => lot.expiresOn < today);
  const fresh = others.filter((lot) => lot.expiresOn >= today);
  const undatedOnHand = Math.max(
    0,
    roundQuantity(
      input.onHand - lots.reduce((sum, lot) => sum + lot.quantity, 0),
    ),
  );
  const undated = 'UNDATED' as const;
  const order: Array<AllocatableLot | typeof undated> =
    mode === 'DISCARD'
      ? [...preferred, ...expired, undated, ...fresh]
      : mode === 'CORRECT'
        ? [undated, ...fresh, ...expired]
        : [undated, ...fresh];

  const result: LotAllocation = { takes: [], undated: 0, missing: 0 };
  let left = input.quantity;
  for (const source of order) {
    if (left <= 0) {
      break;
    }
    const available = source === undated ? undatedOnHand : source.quantity;
    const quantity = roundQuantity(Math.min(left, available));
    if (quantity <= 0) {
      continue;
    }
    if (source === undated) {
      result.undated = quantity;
    } else {
      result.takes.push({ lotId: source.id, quantity });
    }
    left = roundQuantity(left - quantity);
  }
  result.missing = left;
  return result;
}

/**
 * How much of each lot will probably still be there when it expires, if the ingredient keeps being
 * used at `dailyUsage`, soonest expiry first. Null without usage history: nothing to judge by.
 */
export function atRiskQuantities(
  lots: Array<{ id: string; quantity: number; daysLeft: number }>,
  dailyUsage: number,
): Map<string, number | null> {
  const result = new Map<string, number | null>();
  let usedBefore = 0;
  for (const lot of [...lots].sort((a, b) => a.daysLeft - b.daysLeft)) {
    if (dailyUsage <= 0) {
      result.set(lot.id, null);
      continue;
    }
    // Goods expiring today can still be used today.
    const usable = dailyUsage * Math.max(1, lot.daysLeft) - usedBefore;
    const used = Math.min(lot.quantity, Math.max(0, usable));
    usedBefore += used;
    result.set(lot.id, roundQuantity(lot.quantity - used));
  }
  return result;
}
