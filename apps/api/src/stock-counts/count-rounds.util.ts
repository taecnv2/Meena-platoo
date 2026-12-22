import {
  addDays,
  daysBetween,
  startOfBusinessWeek,
} from '../common/utils/business-date.util';

export const COUNT_ROUND_SCOPES = ['ALL', 'HIGH_VALUE', 'CATEGORIES'] as const;
export type CountRoundScope = (typeof COUNT_ROUND_SCOPES)[number];

export interface CountRound {
  id: string;
  name: string;
  everyDays: number;
  /** Everything in the zone, the few items most money goes through, or chosen categories. */
  scope: CountRoundScope;
  /** HIGH_VALUE: how many items. */
  topCount: number;
  /** CATEGORIES: which ones. */
  categoryIds: string[];
  /** Empty = every zone. */
  zoneIds: string[];
}

/** Used until the restaurant sets its own rounds. */
export const DEFAULT_COUNT_ROUNDS: CountRound[] = [
  {
    id: '000000000000000000000001',
    name: 'นับทั้งโซน',
    everyDays: 7,
    scope: 'ALL',
    topCount: 0,
    categoryIds: [],
    zoneIds: [],
  },
];

/** The latest finished count of one kind in a zone. */
export interface CountedGroup {
  zoneId: string;
  roundId: string | null;
  /** A whole-zone count also does the job of every smaller round. */
  coversZone: boolean;
  countedOn: string;
}

export interface CountScheduleRow {
  zoneId: string;
  roundId: string;
  roundName: string;
  everyDays: number;
  lastCountedOn: string | null;
  /** null when it was never counted: due now. */
  dueOn: string | null;
  /** 0 = due today, negative = days left, null = never counted. */
  overdueDays: number | null;
  isDue: boolean;
}

export function buildCountSchedule(
  rounds: CountRound[],
  zoneIds: string[],
  counted: CountedGroup[],
  today: string,
): CountScheduleRow[] {
  return rounds
    .flatMap((round) =>
      zoneIds
        .filter(
          (zoneId) =>
            round.zoneIds.length === 0 || round.zoneIds.includes(zoneId),
        )
        .map((zoneId): CountScheduleRow => {
          const lastCountedOn = counted
            .filter(
              (row) =>
                row.zoneId === zoneId &&
                (row.coversZone || row.roundId === round.id),
            )
            .reduce<string | null>(
              (last, row) =>
                !last || row.countedOn > last ? row.countedOn : last,
              null,
            );
          const dueOn = lastCountedOn
            ? addDays(lastCountedOn, round.everyDays)
            : null;
          const overdueDays = dueOn ? daysBetween(dueOn, today) : null;
          return {
            zoneId,
            roundId: round.id,
            roundName: round.name,
            everyDays: round.everyDays,
            lastCountedOn,
            dueOn,
            overdueDays,
            isDue: overdueDays === null || overdueDays >= 0,
          };
        }),
    )
    .sort(
      (a, b) => (b.overdueDays ?? Infinity) - (a.overdueDays ?? Infinity) || 0,
    );
}

const DAILY_REMINDERS = 3;

/**
 * Every morning for the first days, then once a week, so a round nobody does doesn't bury the
 * other notices. A zone that was never counted is mentioned on Mondays.
 */
export function shouldRemind(row: CountScheduleRow, today: string): boolean {
  if (!row.isDue) {
    return false;
  }
  if (row.overdueDays === null) {
    return startOfBusinessWeek(today) === today;
  }
  return row.overdueDays <= DAILY_REMINDERS || row.overdueDays % 7 === 0;
}

/** Counting this share of the list finishes the round; scanning two items does not. */
const COMPLETE_SHARE = 0.5;

export function isRoundComplete(
  sheetIds: string[],
  countedIds: string[],
): boolean {
  const counted = new Set(countedIds);
  const done = sheetIds.filter((id) => counted.has(id)).length;
  return done >= sheetIds.length * COMPLETE_SHARE;
}
