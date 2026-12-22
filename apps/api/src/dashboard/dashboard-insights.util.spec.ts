import {
  buildDailyTrend,
  clampInsightDays,
  lastNDays,
  rankLowStock,
} from './dashboard-insights.util';

describe('dashboard insights util', () => {
  it('clamps the day window to 7-90 and defaults to 14', () => {
    expect(clampInsightDays(undefined)).toBe(14);
    expect(clampInsightDays(Number.NaN)).toBe(14);
    expect(clampInsightDays(1)).toBe(7);
    expect(clampInsightDays(30.9)).toBe(30);
    expect(clampInsightDays(400)).toBe(90);
  });

  it('lists consecutive local days ending today, across a month boundary', () => {
    expect(lastNDays(new Date('2026-03-01T17:30:00Z'), 3)).toEqual([
      '2026-02-28',
      '2026-03-01',
      '2026-03-02',
    ]);
  });

  it('buckets movement value into in / out / waste and ignores days outside the window', () => {
    const trend = buildDailyTrend(
      ['2026-12-21', '2026-12-22'],
      [
        {
          day: '2026-12-21',
          movementType: 'STOCK_IN',
          totalCost: 100.004,
          count: 2,
        },
        {
          day: '2026-12-21',
          movementType: 'ADJUSTMENT_IN',
          totalCost: 5,
          count: 1,
        },
        {
          day: '2026-12-22',
          movementType: 'STOCK_OUT',
          totalCost: 40,
          count: 1,
        },
        {
          day: '2026-12-22',
          movementType: 'AUTO_DEDUCTION',
          totalCost: 10,
          count: 1,
        },
        { day: '2026-12-22', movementType: 'WASTE', totalCost: 7.5, count: 1 },
        {
          day: '2026-12-01',
          movementType: 'STOCK_IN',
          totalCost: 999,
          count: 9,
        },
      ],
    );

    expect(trend).toEqual([
      {
        date: '2026-12-21',
        inValue: 105,
        outValue: 0,
        wasteValue: 0,
        movementCount: 3,
      },
      {
        date: '2026-12-22',
        inValue: 0,
        outValue: 50,
        wasteValue: 7.5,
        movementCount: 3,
      },
    ]);
  });

  it('ranks only items at or under a positive minimum, emptiest first, and limits the list', () => {
    const base = { ingredientId: 'x', unitName: 'ขวด' };
    const ranked = rankLowStock(
      [
        {
          ...base,
          code: 'OK',
          name: 'ปกติ',
          totalQuantity: 10,
          minimumStock: 5,
        },
        {
          ...base,
          code: 'HALF',
          name: 'ครึ่ง',
          totalQuantity: 5,
          minimumStock: 10,
        },
        {
          ...base,
          code: 'NEG',
          name: 'ติดลบ',
          totalQuantity: -2,
          minimumStock: 4,
        },
        {
          ...base,
          code: 'EDGE',
          name: 'พอดี',
          totalQuantity: 3,
          minimumStock: 3,
        },
        {
          ...base,
          code: 'NOMIN',
          name: 'ไม่มีขั้นต่ำ',
          totalQuantity: 0,
          minimumStock: 0,
        },
      ],
      2,
    );

    expect(ranked.map((item) => [item.code, item.ratio])).toEqual([
      ['NEG', 0],
      ['HALF', 0.5],
    ]);
  });
});
