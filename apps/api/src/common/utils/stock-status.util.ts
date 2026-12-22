export type StockStatus = 'OUT_OF_STOCK' | 'LOW_STOCK' | 'NORMAL';

/**
 * The one rule for "running low", used by the balance page, reports and alerts: the whole
 * restaurant's total against the ingredient's minimum, and exactly at the minimum counts as low.
 */
export function resolveStockStatus(
  totalQuantity: number,
  minimumStock: number,
): StockStatus {
  if (totalQuantity <= 0) {
    return 'OUT_OF_STOCK';
  }
  return totalQuantity <= minimumStock ? 'LOW_STOCK' : 'NORMAL';
}
