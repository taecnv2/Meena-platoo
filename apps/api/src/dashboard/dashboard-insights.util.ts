/**
 * Pure helpers behind GET /dashboard/insights. Kept free of Mongo so the bucketing and
 * ranking rules can be unit-tested directly.
 */

export const INSIGHT_DAYS_MIN = 7;
export const INSIGHT_DAYS_MAX = 90;
export const INSIGHT_DAYS_DEFAULT = 14;

/** Goods coming into the restaurant (transfers are internal moves, so they are excluded). */
export const TREND_IN_TYPES = ['STOCK_IN', 'ADJUSTMENT_IN'] as const;
/** Goods used, sold or written off by adjustment (transfers excluded). */
export const TREND_OUT_TYPES = [
  'STOCK_OUT',
  'AUTO_DEDUCTION',
  'ADJUSTMENT_OUT',
] as const;
/** Undoes an AUTO_DEDUCTION: subtracted from what went out. */
export const TREND_CANCEL_TYPES = ['AUTO_DEDUCTION_CANCEL'] as const;
export const TREND_WASTE_TYPES = ['WASTE'] as const;

export interface TrendPoint {
  date: string;
  inValue: number;
  outValue: number;
  wasteValue: number;
  movementCount: number;
}

export interface TrendRow {
  day: string;
  movementType: string;
  totalCost: number;
  count: number;
}

export interface LowStockLevel {
  ingredientId: string;
  code: string;
  name: string;
  unitName: string;
  totalQuantity: number;
  minimumStock: number;
}

export interface LowStockItem extends LowStockLevel {
  /** totalQuantity / minimumStock: 0 = empty, 1 = exactly at the minimum. */
  ratio: number;
}

export function clampInsightDays(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) {
    return INSIGHT_DAYS_DEFAULT;
  }
  return Math.min(
    INSIGHT_DAYS_MAX,
    Math.max(INSIGHT_DAYS_MIN, Math.trunc(value)),
  );
}

/** 'YYYY-MM-DD' keys (server-local, like the ledger report) for the last `count` days ending today. */
export function lastNDays(now: Date, count: number): string[] {
  const days: string[] = [];
  for (let offset = count - 1; offset >= 0; offset -= 1) {
    days.push(
      toDayKey(
        new Date(now.getFullYear(), now.getMonth(), now.getDate() - offset),
      ),
    );
  }
  return days;
}

export function toDayKey(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

/** One zero-filled point per day, summing movement value into in / out / waste buckets. */
export function buildDailyTrend(
  days: string[],
  rows: TrendRow[],
): TrendPoint[] {
  const byDay = new Map<string, TrendPoint>(
    days.map((date) => [
      date,
      { date, inValue: 0, outValue: 0, wasteValue: 0, movementCount: 0 },
    ]),
  );
  for (const row of rows) {
    const point = byDay.get(row.day);
    if (!point) {
      continue;
    }
    point.movementCount += row.count;
    if (isOneOf(TREND_IN_TYPES, row.movementType)) {
      point.inValue += row.totalCost;
    } else if (isOneOf(TREND_OUT_TYPES, row.movementType)) {
      point.outValue += row.totalCost;
    } else if (isOneOf(TREND_CANCEL_TYPES, row.movementType)) {
      point.outValue -= row.totalCost;
    } else if (isOneOf(TREND_WASTE_TYPES, row.movementType)) {
      point.wasteValue += row.totalCost;
    }
  }
  return [...byDay.values()].map((point) => ({
    ...point,
    inValue: round2(point.inValue),
    outValue: round2(point.outValue),
    wasteValue: round2(point.wasteValue),
  }));
}

/**
 * Ingredients at or under a positive minimum, most urgent first (lowest quantity-to-minimum
 * ratio; empty items lead), ties broken by Thai name order.
 */
export function rankLowStock(
  levels: LowStockLevel[],
  limit: number,
): LowStockItem[] {
  return levels
    .filter(
      (level) =>
        level.minimumStock > 0 && level.totalQuantity <= level.minimumStock,
    )
    .map((level) => ({
      ...level,
      totalQuantity: round2(level.totalQuantity),
      ratio: round2(Math.max(0, level.totalQuantity) / level.minimumStock),
    }))
    .sort((a, b) => a.ratio - b.ratio || a.name.localeCompare(b.name, 'th'))
    .slice(0, limit);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function isOneOf(list: readonly string[], value: string): boolean {
  return list.includes(value);
}
