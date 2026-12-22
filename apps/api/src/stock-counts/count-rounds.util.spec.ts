import {
  buildCountSchedule,
  DEFAULT_COUNT_ROUNDS,
  isRoundComplete,
  shouldRemind,
  type CountRound,
} from './count-rounds.util';

const TODAY = '2026-12-23'; // a Wednesday
const [weekly] = DEFAULT_COUNT_ROUNDS;
const key: CountRound = {
  ...weekly,
  id: 'key',
  name: 'ของสำคัญ',
  everyDays: 2,
  scope: 'HIGH_VALUE',
  topCount: 10,
};
const count = (
  countedOn: string,
  roundId: string | null,
  coversZone = false,
) => ({
  zoneId: 'kitchen',
  roundId,
  coversZone,
  countedOn,
});
const schedule = (
  counted: ReturnType<typeof count>[],
  rounds = [weekly, key],
) =>
  new Map(
    buildCountSchedule(rounds, ['kitchen'], counted, TODAY).map((row) => [
      row.roundId,
      row,
    ]),
  );

describe('buildCountSchedule', () => {
  it('is due now when never counted', () => {
    expect(schedule([]).get('key')).toMatchObject({
      isDue: true,
      overdueDays: null,
      dueOn: null,
    });
  });

  it('is due on the day the interval is up, not before', () => {
    expect(schedule([count('2026-12-22', 'key')]).get('key')).toMatchObject({
      isDue: false,
      overdueDays: -1,
      dueOn: '2026-12-24',
    });
    expect(schedule([count('2026-12-21', 'key')]).get('key')).toMatchObject({
      isDue: true,
      overdueDays: 0,
    });
  });

  it('lets a whole-zone count do every round, but not the other way round', () => {
    expect(schedule([count('2026-12-22', null, true)]).get('key')?.isDue).toBe(
      false,
    );
    expect(schedule([count('2026-12-22', 'key')]).get(weekly.id)?.isDue).toBe(
      true,
    );
  });

  it('asks only the zones the round names, the longest overdue first', () => {
    const rows = buildCountSchedule(
      [weekly, { ...key, zoneIds: ['bar'] }],
      ['kitchen', 'bar'],
      [
        count('2026-12-01', null, true),
        { ...count('2026-12-15', null, true), zoneId: 'bar' },
      ],
      TODAY,
    );
    expect(
      rows.map((row) => [row.zoneId, row.roundId, row.overdueDays]),
    ).toEqual([
      ['kitchen', weekly.id, 15],
      ['bar', 'key', 6],
      ['bar', weekly.id, 1],
    ]);
  });
});

describe('shouldRemind', () => {
  const row = (overdueDays: number | null) => ({
    ...schedule([]).get('key')!,
    overdueDays,
    isDue: overdueDays === null || overdueDays >= 0,
  });

  it('reminds daily at first, then weekly', () => {
    const days = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 14];
    expect(days.filter((day) => shouldRemind(row(day), TODAY))).toEqual([
      0, 1, 2, 3, 7, 14,
    ]);
  });

  it('mentions a zone that was never counted on Mondays only', () => {
    expect(shouldRemind(row(null), TODAY)).toBe(false);
    expect(shouldRemind(row(null), '2026-12-21')).toBe(true);
  });
});

describe('isRoundComplete', () => {
  it('needs at least half of the list', () => {
    expect(isRoundComplete(['a', 'b', 'c', 'd'], ['a'])).toBe(false);
    expect(isRoundComplete(['a', 'b', 'c', 'd'], ['a', 'b'])).toBe(true);
    // Things found that were not on the list don't count towards it.
    expect(isRoundComplete(['a', 'b', 'c', 'd'], ['a', 'x', 'y'])).toBe(false);
    expect(isRoundComplete([], ['x'])).toBe(true);
  });
});
