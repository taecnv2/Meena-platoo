import { buildDateRangeQuery } from './date-range.util';

describe('buildDateRangeQuery', () => {
  it('covers whole days in Thai time, whatever timezone the server runs in', () => {
    const range = buildDateRangeQuery('2026-12-22', '2026-12-22');
    expect(range?.$gte?.toISOString()).toBe('2026-12-21T17:00:00.000Z');
    expect(range?.$lte?.toISOString()).toBe('2026-12-22T16:59:59.999Z');
  });
  it('leaves an open end out', () => {
    expect(buildDateRangeQuery('2026-12-22')).toEqual({
      $gte: new Date('2026-12-21T17:00:00.000Z'),
    });
    expect(buildDateRangeQuery()).toBeUndefined();
  });
});
