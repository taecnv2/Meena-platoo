import { activityRange, comparisonPeriods } from './report-period.util';

// 01:00 on Tuesday 22 December in Bangkok, still the 21st in UTC.
const NOW = new Date('2026-12-21T18:00:00.000Z');
const iso = (range: { from: Date; to: Date }) => [
  range.from.toISOString(),
  range.to.toISOString(),
];

describe('activityRange', () => {
  it('defaults to this Thai month up to now', () => {
    expect(iso(activityRange(undefined, undefined, NOW))).toEqual([
      '2026-11-30T17:00:00.000Z',
      '2026-12-21T18:00:00.000Z',
    ]);
  });
});

describe('comparisonPeriods', () => {
  it.each([
    [
      'TODAY_VS_YESTERDAY',
      '2026-12-21T17:00:00.000Z',
      '2026-12-20T17:00:00.000Z',
      '2026-12-20T18:00:00.000Z',
    ],
    [
      'THIS_WEEK_VS_LAST_WEEK',
      '2026-12-20T17:00:00.000Z',
      '2026-12-13T17:00:00.000Z',
      '2026-12-14T18:00:00.000Z',
    ],
    [
      'THIS_MONTH_VS_LAST_MONTH',
      '2026-11-30T17:00:00.000Z',
      '2026-10-31T17:00:00.000Z',
      '2026-11-21T18:00:00.000Z',
    ],
    [
      'THIS_YEAR_VS_LAST_YEAR',
      '2025-12-31T17:00:00.000Z',
      '2024-12-31T17:00:00.000Z',
      '2025-12-21T18:00:00.000Z',
    ],
  ] as const)(
    '%s starts on the Thai calendar and stops at the same elapsed time',
    (type, currentFrom, previousFrom, previousTo) => {
      const { current, previous } = comparisonPeriods(
        type,
        undefined,
        undefined,
        NOW,
      );
      expect(iso(current)).toEqual([currentFrom, NOW.toISOString()]);
      expect(iso(previous)).toEqual([previousFrom, previousTo]);
    },
  );

  it('asks for both dates of a custom period', () => {
    expect(() => comparisonPeriods('CUSTOM', '2026-12-01')).toThrow(
      'ต้องระบุ dateFrom และ dateTo',
    );
  });
});
