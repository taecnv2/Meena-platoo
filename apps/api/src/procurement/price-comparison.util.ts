import {
  baselinePrice,
  priceChangePercent,
} from '../inventory/price-history.util';

export interface Purchase {
  supplierId: string;
  /** Per base unit. */
  unitCost: number;
  at: Date;
}

export interface SupplierPrice {
  supplierId: string;
  lastCost: number;
  lastAt: Date;
  /** Average of the few purchases before the last one; null after a single purchase. */
  averageBefore: number | null;
  changePercent: number | null;
  /** Oldest first. */
  history: Array<{ at: Date; unitCost: number }>;
}

const HISTORY_POINTS = 12;

/** One entry per supplier, cheapest latest price first. */
export function summarizePrices(purchases: Purchase[]): SupplierPrice[] {
  const bySupplier = new Map<string, Purchase[]>();
  for (const purchase of purchases) {
    const list = bySupplier.get(purchase.supplierId) ?? [];
    list.push(purchase);
    bySupplier.set(purchase.supplierId, list);
  }
  return [...bySupplier]
    .map(([supplierId, list]) => {
      const newestFirst = [...list].sort(
        (a, b) => b.at.getTime() - a.at.getTime(),
      );
      const [last, ...earlier] = newestFirst;
      const averageBefore = baselinePrice(earlier.map((row) => row.unitCost));
      return {
        supplierId,
        lastCost: last.unitCost,
        lastAt: last.at,
        averageBefore,
        changePercent: priceChangePercent(last.unitCost, averageBefore),
        history: newestFirst
          .slice(0, HISTORY_POINTS)
          .reverse()
          .map(({ at, unitCost }) => ({ at, unitCost })),
      };
    })
    .sort((a, b) => a.lastCost - b.lastCost);
}
