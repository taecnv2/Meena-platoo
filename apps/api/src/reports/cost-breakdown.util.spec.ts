import { costChange, previousPeriod } from './cost-breakdown.util';

describe('previousPeriod', () => {
  it.each([
    ['2026-12-01', '2026-12-22', '2026-11-01', '2026-11-22'],
    ['2026-12-01', '2026-12-31', '2026-11-01', '2026-11-30'],
    // A short month still compares whole with whole.
    ['2026-02-01', '2026-02-28', '2026-01-01', '2026-01-31'],
    // There is no 30 February.
    ['2026-03-01', '2026-03-30', '2026-02-01', '2026-02-28'],
    ['2026-01-01', '2026-01-10', '2025-12-01', '2025-12-10'],
    // Not a month: the same number of days just before.
    ['2026-12-14', '2026-12-20', '2026-12-07', '2026-12-13'],
    ['2026-12-22', '2026-12-22', '2026-12-21', '2026-12-21'],
    ['2026-11-01', '2026-12-10', '2026-09-22', '2026-10-31'],
  ])(
    '%s to %s compares with %s to %s',
    (from, to, previousFrom, previousTo) => {
      expect(previousPeriod({ from, to })).toEqual({
        from: previousFrom,
        to: previousTo,
      });
    },
  );
});

describe('costChange', () => {
  it('gives the share of the total and the change', () => {
    expect(costChange(150, 120, 600)).toEqual({
      cost: 150,
      previousCost: 120,
      percent: 25,
      changePercent: 25,
    });
  });

  it('has nothing to say when there is nothing to compare with', () => {
    expect(costChange(50, 0, 50).changePercent).toBeNull();
    expect(costChange(0, 0, 0).percent).toBeNull();
  });
});
