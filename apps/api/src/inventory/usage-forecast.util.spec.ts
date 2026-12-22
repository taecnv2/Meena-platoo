import { addDays } from '../common/utils/business-date.util';
import {
  daysCovered,
  forecastUsage,
  patternWindow,
  suggestedZoneMinimum,
  usageByWeekday,
  weekdayIndex,
  weekdayPattern,
} from './usage-forecast.util';

const MONDAY = '2026-12-21';
const FRIDAY = '2026-12-25';
/** Weekend days use three times what the others do: 5 x 0.6 + 2 x 2 = 7. */
const WEEKEND = [0.6, 0.6, 0.6, 0.6, 0.6, 2, 2];

describe('patternWindow', () => {
  it('takes whole weeks up to yesterday, eight at most', () => {
    expect(patternWindow(MONDAY, '2025-01-01')).toEqual({
      from: addDays(MONDAY, -56),
      to: addDays(MONDAY, -1),
      weeks: 8,
    });
    expect(patternWindow(MONDAY, addDays(MONDAY, -33))?.weeks).toBe(4);
  });

  it('waits for four recorded weeks', () => {
    expect(patternWindow(MONDAY, addDays(MONDAY, -28))).toBeNull();
    expect(patternWindow(MONDAY, null)).toBeNull();
  });
});

describe('weekdayPattern', () => {
  const window = patternWindow(MONDAY, '2025-01-01')!;
  const every = (use: (weekday: number) => number) =>
    new Map(
      Array.from({ length: 56 }, (_, day) => {
        const date = addDays(window.from, day);
        return [date, use(weekdayIndex(date))] as const;
      }),
    );

  it('compares each weekday with the average day', () => {
    const pattern = weekdayPattern(
      every((day) => (day >= 5 ? 20 : 6)),
      window,
    )!;
    expect(pattern[0]).toBeCloseTo(0.6);
    expect(pattern[6]).toBeCloseTo(2);
    expect(pattern.reduce((sum, row) => sum + row, 0)).toBeCloseTo(7);
  });

  it('keeps a weekday without any use at zero', () => {
    expect(
      weekdayPattern(
        every((day) => (day === 0 ? 0 : 7)),
        window,
      )![0],
    ).toBe(0);
  });

  it('gives no pattern to goods taken out once a week', () => {
    expect(
      weekdayPattern(
        every((day) => (day === 0 ? 30 : 0)),
        window,
      ),
    ).toBeNull();
  });

  it('ignores today and anything before the window', () => {
    const used = every(() => 5);
    used.set(MONDAY, 1000);
    used.set(addDays(window.from, -1), 1000);
    expect(weekdayPattern(used, window)).toEqual([1, 1, 1, 1, 1, 1, 1]);
  });
});

describe('forecastUsage', () => {
  it('counts the days that are really coming', () => {
    expect(forecastUsage(10, WEEKEND, MONDAY, 3)).toBe(18);
    expect(forecastUsage(10, WEEKEND, FRIDAY, 3)).toBe(46);
  });

  it('is the plain average over whole weeks or without a pattern', () => {
    expect(forecastUsage(10, WEEKEND, FRIDAY, 7)).toBe(70);
    expect(forecastUsage(10, null, FRIDAY, 3)).toBe(30);
  });
});

describe('daysCovered', () => {
  it('runs out sooner before a busy weekend', () => {
    expect(daysCovered(24, 10, WEEKEND, MONDAY)).toBe(4);
    expect(daysCovered(16, 10, WEEKEND, FRIDAY)).toBe(1.5);
  });

  it('counts whole weeks and then the rest', () => {
    expect(daysCovered(76, 10, WEEKEND, MONDAY)).toBe(8);
    expect(daysCovered(70, 10, WEEKEND, MONDAY)).toBe(7);
  });

  it('matches a plain division without a pattern', () => {
    expect(daysCovered(0.3, 0.1, null, MONDAY)).toBe(3);
    expect(daysCovered(5, 0, WEEKEND, MONDAY)).toBeNull();
  });

  it('says 0 for an empty shelf even on a day without use', () => {
    expect(daysCovered(0, 10, [0, 2, 1, 1, 1, 1, 1], MONDAY)).toBe(0);
  });
});

describe('zone figures', () => {
  it('suggests enough for the two busiest days in a row', () => {
    expect(suggestedZoneMinimum(10, WEEKEND)).toBe(40);
    expect(suggestedZoneMinimum(10, null)).toBe(20);
    expect(suggestedZoneMinimum(0.12, null)).toBe(0.3);
    expect(suggestedZoneMinimum(0, null)).toBeNull();
  });

  it('spells out the use of each weekday', () => {
    expect(usageByWeekday(10, WEEKEND)).toEqual([6, 6, 6, 6, 6, 20, 20]);
    expect(usageByWeekday(10, null)).toBeNull();
    expect(usageByWeekday(0, WEEKEND)).toBeNull();
  });
});
