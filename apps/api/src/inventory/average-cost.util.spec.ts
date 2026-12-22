import { movingAverageCost } from './average-cost.util';

describe('movingAverageCost', () => {
  const base = {
    onHandQuantity: 10,
    currentCost: 100,
    receivedQuantity: 30,
    receivedCost: 120,
  };

  it('weights the old and new price by quantity', () => {
    expect(movingAverageCost(base)).toBe(115);
  });

  it('takes the received price when nothing is on hand or no cost was set', () => {
    expect(movingAverageCost({ ...base, onHandQuantity: 0 })).toBe(120);
    expect(movingAverageCost({ ...base, currentCost: 0 })).toBe(120);
  });

  it('keeps the current cost when the received price is unknown', () => {
    expect(movingAverageCost({ ...base, receivedCost: 0 })).toBe(100);
  });
});
