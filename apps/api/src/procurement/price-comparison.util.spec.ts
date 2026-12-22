import { summarizePrices } from './price-comparison.util';

describe('summarizePrices', () => {
  const buy = (supplierId: string, unitCost: number, day: number) => ({
    supplierId,
    unitCost,
    at: new Date(Date.UTC(2026, 11, day)),
  });

  it('compares each last price with the three before it, cheapest supplier first', () => {
    const [cheapest, dearer] = summarizePrices([
      buy('a', 10, 1),
      buy('a', 100, 2),
      buy('b', 90, 2),
      buy('a', 100, 3),
      buy('a', 100, 4),
      buy('a', 120, 5),
    ]);
    expect(cheapest).toMatchObject({
      supplierId: 'b',
      lastCost: 90,
      averageBefore: null,
      changePercent: null,
    });
    expect(dearer).toMatchObject({
      supplierId: 'a',
      lastCost: 120,
      averageBefore: 100,
      changePercent: 20,
    });
    expect(dearer.history.map((point) => point.unitCost)).toEqual([
      10, 100, 100, 100, 120,
    ]);
  });
});
