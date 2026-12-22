import { nameKey } from './name-key.util';
import {
  costLines,
  costPercent,
  priceForTarget,
  sumCost,
  type CostContext,
} from './recipe-cost.util';

const context: CostContext = {
  units: new Map([
    ['kg', { _id: 'kg', code: 'KG', type: 'WEIGHT', conversionFactor: 1 }],
    ['g', { _id: 'g', code: 'G', type: 'WEIGHT', conversionFactor: 0.001 }],
    ['bag', { _id: 'bag', code: 'BAG', type: 'COUNT', conversionFactor: 1 }],
  ]),
  ingredients: new Map([
    [
      'squid',
      { _id: 'squid', name: 'หมึก', baseUnitId: 'kg', defaultCost: 270 },
    ],
    ['pork', { _id: 'pork', name: 'หมู', baseUnitId: 'bag', defaultCost: 48 }],
  ]),
};

describe('recipe cost', () => {
  it('costs each line in the unit it was written in', () => {
    const [squid, pork] = costLines(
      [
        { ingredientId: 'squid', quantity: 250, unitId: 'g' },
        { ingredientId: 'pork', quantity: 1, unitId: 'bag' },
      ],
      context,
    );
    expect(squid.baseQuantity).toBeCloseTo(0.25);
    expect(squid.unitCost).toBeCloseTo(0.27);
    expect(squid.cost).toBeCloseTo(67.5);
    expect(sumCost([squid, pork])).toBe(115.5);
  });

  it('marks a line whose unit no longer converts instead of guessing', () => {
    const [line] = costLines(
      [{ ingredientId: 'pork', quantity: 1, unitId: 'kg' }],
      context,
    );
    expect(line).toMatchObject({ baseQuantity: null, unitCost: null, cost: 0 });
  });

  it('gives the cost percentage and the price that meets the target', () => {
    expect(costPercent(126.7, 320)).toBe(39.6);
    expect(costPercent(10, 0)).toBeNull();
    expect(priceForTarget(126.7, 35)).toBe(365);
    expect(priceForTarget(35, 35)).toBe(100);
  });

  it('matches names regardless of spacing, case and full-width characters', () => {
    expect(nameKey(' Singha  620ml ')).toBe(nameKey('singha620ML'));
    expect(nameKey('ข้าวผัด ปู')).toBe(nameKey('ข้าวผัดปู'));
  });
});
