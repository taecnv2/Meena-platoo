interface OrderLine {
  orderedQuantity: number;
  receivedQuantity: number;
  unitCost: number;
}

export interface OrderProgress {
  orderedValue: number;
  /** Ordered but not delivered yet. */
  outstandingValue: number;
  /** 0-100, by value; by lines when nothing on the order has a price. */
  receivedPercent: number;
}

/** Quantities of different ingredients don't add up, so progress is measured in baht. */
export function orderProgress(items: OrderLine[]): OrderProgress {
  const share = (item: OrderLine) =>
    item.orderedQuantity > 0
      ? Math.min(1, item.receivedQuantity / item.orderedQuantity)
      : 1;
  const value = (item: OrderLine) => item.orderedQuantity * item.unitCost;
  const ordered = items.reduce((sum, item) => sum + value(item), 0);
  const received = items.reduce(
    (sum, item) => sum + value(item) * share(item),
    0,
  );
  const ratio =
    ordered > 0
      ? received / ordered
      : items.reduce((sum, item) => sum + share(item), 0) /
        Math.max(1, items.length);
  return {
    orderedValue: round2(ordered),
    outstandingValue: round2(ordered - received),
    // Never show 100% while something is still missing, nor 0% once something came.
    receivedPercent:
      ratio >= 1
        ? 100
        : ratio <= 0
          ? 0
          : Math.min(99, Math.max(1, Math.round(ratio * 100))),
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
