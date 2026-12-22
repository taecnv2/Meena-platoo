/** Baht and percentages. */
export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Quantities and unit costs, free of floating-point dust such as 0.30000000000000004. */
export function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}
