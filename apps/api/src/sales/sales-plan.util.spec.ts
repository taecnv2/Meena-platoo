import { mergeLines, planDeductions } from './sales-plan.util';

const usage = (quantity: number, ingredientId = 'a') => ({
  ingredientId,
  zoneId: 'k',
  quantity,
  unit: 'KG',
});

describe('mergeLines', () => {
  it('adds up rows with the same name', () => {
    expect(
      mergeLines(
        [
          { name: 'ข้าว', quantity: 2, amount: 100 },
          { name: 'น้ำ', quantity: 1 },
          { name: 'ข้าว', quantity: 3, amount: 150 },
        ],
        (name) => name,
      ),
    ).toEqual([
      { name: 'ข้าว', quantity: 5, amount: 250 },
      { name: 'น้ำ', quantity: 1 },
    ]);
  });
});

describe('planDeductions', () => {
  it('totals the usage of every line and leaves enough stock alone', () => {
    const [row] = planDeductions(
      [{ usages: [usage(0.1)] }, { usages: [usage(0.2)] }],
      new Map([['a|k', 1]]),
      new Map(),
    );
    expect(row).toMatchObject({ quantity: 0.3, deduct: 0.3, shortage: 0 });
  });

  it('takes only what is there and reports the rest as a shortage', () => {
    const [row] = planDeductions(
      [{ usages: [usage(5)] }],
      new Map([['a|k', 4]]),
      new Map(),
    );
    expect(row).toMatchObject({ available: 4, deduct: 4, shortage: 1 });
  });

  it('does not deduct what a later stock count already took off', () => {
    const [row] = planDeductions(
      [{ usages: [usage(5)] }],
      new Map([['a|k', 4]]),
      new Map([['a|k', 'COUNTED' as const]]),
    );
    expect(row).toMatchObject({ quantity: 5, deduct: 0, shortage: 0 });
  });
});
