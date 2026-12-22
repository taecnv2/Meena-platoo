import { roundQuantity } from '../ingredients/unit-conversion.util';
import type { SalesLineKind } from './schemas/sales-day.schema';

export interface PlannedUsage {
  ingredientId: string;
  zoneId: string;
  quantity: number;
  unit: string;
}

export interface PlannedLine {
  name: string;
  /** null = nobody has said what this name is yet. */
  kind: SalesLineKind | null;
  recipeId: string | null;
  ingredientId: string | null;
  unitId: string | null;
  zoneId: string | null;
  quantity: number;
  amount: number;
  cost: number;
  usages: PlannedUsage[];
}

export type CountCoverage = 'COUNTED' | 'COUNT_PENDING';

export interface Deduction extends PlannedUsage {
  /** Usable now (expired goods left out). */
  available: number;
  /** What will really be taken. */
  deduct: number;
  shortage: number;
  /**
   * COUNTED: a stock count made after these sales already took them off, so nothing is deducted.
   * COUNT_PENDING: such a count still waits for approval, so the sales must wait for it.
   */
  coverage: CountCoverage | null;
}

export function placeKey(row: {
  ingredientId: string;
  zoneId: string;
}): string {
  return `${row.ingredientId}|${row.zoneId}`;
}

/** The same item can appear on several rows (sizes, tables): one line per name. */
export function mergeLines<
  T extends { name: string; quantity: number; amount?: number },
>(lines: T[], key: (name: string) => string): T[] {
  const merged = new Map<string, T>();
  for (const line of lines) {
    const id = key(line.name);
    const existing = merged.get(id);
    if (!existing) {
      merged.set(id, { ...line });
      continue;
    }
    existing.quantity = roundQuantity(existing.quantity + line.quantity);
    if (existing.amount !== undefined || line.amount !== undefined) {
      existing.amount = (existing.amount ?? 0) + (line.amount ?? 0);
    }
  }
  return [...merged.values()];
}

/** Totals what every line uses per ingredient and zone and compares it with the stock. */
export function planDeductions(
  lines: Array<{ usages: PlannedUsage[] }>,
  available: Map<string, number>,
  coverage: Map<string, CountCoverage>,
): Deduction[] {
  const totals = new Map<string, PlannedUsage>();
  for (const usage of lines.flatMap((line) => line.usages)) {
    const key = placeKey(usage);
    const total = totals.get(key);
    if (total) {
      total.quantity += usage.quantity;
    } else {
      totals.set(key, { ...usage });
    }
  }
  return [...totals].map(([key, usage]) => {
    const quantity = roundQuantity(usage.quantity);
    const onHand = available.get(key) ?? 0;
    const covered = coverage.get(key) ?? null;
    const deduct = covered ? 0 : roundQuantity(Math.min(quantity, onHand));
    return {
      ...usage,
      quantity,
      available: onHand,
      deduct,
      shortage: covered ? 0 : roundQuantity(quantity - deduct),
      coverage: covered,
    };
  });
}
