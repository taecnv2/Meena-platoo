import { roundQuantity } from '../ingredients/unit-conversion.util';
import {
  IN_MOVEMENT_TYPES,
  type MovementType,
} from '../stock-movements/schemas/stock-movement.schema';

export interface CountPoint {
  countedAt: Date;
  /** Last sales day the count already reflects. */
  covers: string;
  quantity: number;
  unit: string;
}

export interface CountWindow {
  /** null: never counted before, so the system's own balance is the starting point. */
  opening: CountPoint | null;
  closing: CountPoint;
}

/**
 * The two counts to compare for a period: the last one inside it, and the last one before it (or,
 * failing that, the first one inside it). null when nothing was counted inside the period.
 * `counts` must be oldest first.
 */
export function pickWindow(
  counts: CountPoint[],
  dateFrom: string,
  dateTo: string,
): CountWindow | null {
  const inside = counts.filter(
    (count) => count.covers >= dateFrom && count.covers <= dateTo,
  );
  const closing = inside.at(-1);
  if (!closing) {
    return null;
  }
  const before = counts.filter((count) => count.covers < dateFrom).at(-1);
  const first = inside[0].covers < closing.covers ? inside[0] : null;
  return { opening: before ?? first, closing };
}

export interface VarianceMovement {
  movementType: MovementType;
  referenceType: string;
  reason: string | null;
  quantity: number;
}

export interface UsageParts {
  opening: number;
  received: number;
  waste: number;
  /** Moved to another zone, made into something else, staff meals, giveaways. */
  otherOut: number;
  closing: number;
  actual: number;
}

/** Stock-outs that are cooking or selling: part of what the recipes should explain. */
const RECIPE_REASONS: Array<string | null> = ['KITCHEN_USE', 'SALE', null];

/**
 * What really left the shelf between two counts. Deductions made from sales and the corrections
 * the counts posted are left out: they are the book-keeping being checked, not movements of goods.
 */
export function actualUsage(
  opening: number,
  closing: number,
  movements: VarianceMovement[],
): UsageParts {
  let received = 0;
  let waste = 0;
  let otherOut = 0;
  for (const row of movements) {
    if (
      row.referenceType === 'STOCK_COUNT' ||
      row.movementType === 'AUTO_DEDUCTION' ||
      row.movementType === 'AUTO_DEDUCTION_CANCEL'
    ) {
      continue;
    }
    if (IN_MOVEMENT_TYPES.includes(row.movementType)) {
      received += row.quantity;
    } else if (row.movementType === 'WASTE') {
      waste += row.quantity;
    } else if (
      row.movementType !== 'STOCK_OUT' ||
      !RECIPE_REASONS.includes(row.reason)
    ) {
      otherOut += row.quantity;
    }
  }
  return {
    opening: roundQuantity(opening),
    received: roundQuantity(received),
    waste: roundQuantity(waste),
    otherOut: roundQuantity(otherOut),
    closing: roundQuantity(closing),
    actual: roundQuantity(opening + received - waste - otherOut - closing),
  };
}
