/**
 * Moving-average cost after goods arrive: the value already on hand plus the value received,
 * spread over the new total. Falls back to the received price when there is nothing on hand (or
 * its cost was never set), and keeps the current cost when the received price is unknown (0).
 */
export function movingAverageCost(input: {
  onHandQuantity: number;
  currentCost: number;
  receivedQuantity: number;
  receivedCost: number;
}): number {
  const { onHandQuantity, currentCost, receivedQuantity, receivedCost } = input;
  if (receivedCost <= 0 || receivedQuantity <= 0) {
    return currentCost;
  }
  if (onHandQuantity <= 0 || currentCost <= 0) {
    return round4(receivedCost);
  }
  const value = onHandQuantity * currentCost + receivedQuantity * receivedCost;
  return round4(value / (onHandQuantity + receivedQuantity));
}

function round4(value: number): number {
  return Math.round(value * 10000) / 10000;
}
