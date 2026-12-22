import { allocateLots, atRiskQuantities } from './lot-allocation.util';

describe('allocateLots', () => {
  const lots = [
    { id: 'late', expiresOn: '2026-12-28', quantity: 5 },
    { id: 'expired', expiresOn: '2026-12-20', quantity: 2 },
    { id: 'soon', expiresOn: '2026-12-22', quantity: 3 },
  ];
  // 12 on hand: 10 dated + 2 undated.
  const base = { lots, onHand: 12, today: '2026-12-22' };

  it('uses undated stock first, then the soonest date, never expired goods', () => {
    expect(allocateLots({ ...base, quantity: 6, mode: 'USE' })).toEqual({
      undated: 2,
      takes: [
        { lotId: 'soon', quantity: 3 },
        { lotId: 'late', quantity: 1 },
      ],
      missing: 0,
    });
  });

  it('reports what only expired goods could cover', () => {
    expect(allocateLots({ ...base, quantity: 11, mode: 'USE' }).missing).toBe(
      1,
    );
  });

  it('writes off expired goods last on a correction and first on waste', () => {
    expect(
      allocateLots({ ...base, quantity: 11, mode: 'CORRECT' }).takes.at(-1),
    ).toEqual({ lotId: 'expired', quantity: 1 });
    expect(
      allocateLots({ ...base, quantity: 3, mode: 'DISCARD' }),
    ).toMatchObject({
      takes: [{ lotId: 'expired', quantity: 2 }],
      undated: 1,
    });
  });

  it('starts waste from the lot that was pointed at', () => {
    expect(
      allocateLots({
        ...base,
        quantity: 1,
        mode: 'DISCARD',
        preferredLotId: 'late',
      }).takes,
    ).toEqual([{ lotId: 'late', quantity: 1 }]);
  });
});

describe('atRiskQuantities', () => {
  it('counts what earlier lots already use up', () => {
    const risk = atRiskQuantities(
      [
        { id: 'b', quantity: 6, daysLeft: 3 },
        { id: 'a', quantity: 5, daysLeft: 1 },
      ],
      2,
    );
    // Day 1 uses 2 of a; by day 3 another 4 of b.
    expect(Object.fromEntries(risk)).toEqual({ a: 3, b: 2 });
  });

  it('judges nothing without usage history', () => {
    expect(
      atRiskQuantities([{ id: 'a', quantity: 5, daysLeft: 1 }], 0).get('a'),
    ).toBeNull();
  });
});
