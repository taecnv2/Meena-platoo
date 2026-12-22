/** How many earlier purchases a new price is judged against. */
export const PRICE_BASELINE_COUNT = 3;

/** Average of the last few prices before the newest one (`earlier` is newest first). */
export function baselinePrice(earlier: number[]): number | null {
  const recent = earlier.slice(0, PRICE_BASELINE_COUNT);
  if (recent.length === 0) {
    return null;
  }
  return recent.reduce((sum, price) => sum + price, 0) / recent.length;
}

/** % above (+) or below (-) the baseline, one decimal. */
export function priceChangePercent(
  price: number,
  baseline: number | null,
): number | null {
  if (!baseline) {
    return null;
  }
  return Math.round((price / baseline - 1) * 1000) / 10;
}
