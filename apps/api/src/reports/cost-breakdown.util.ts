import {
  addDays,
  daysBetween,
  firstOfMonth,
} from '../common/utils/business-date.util';

export const COST_GROUPS = ['USED', 'STAFF_MEAL', 'WASTE', 'SHORTAGE'] as const;
export type CostGroup = (typeof COST_GROUPS)[number];

export interface CostChange {
  cost: number;
  previousCost: number;
  /** Share of the total; null when the total is zero. */
  percent: number | null;
  /** null when there is nothing to compare with. */
  changePercent: number | null;
}

export interface DatePeriod {
  from: string;
  to: string;
}

/**
 * The period to compare with. A range that starts on the 1st is compared with the same days of
 * the month before (1-22 Dec with 1-22 Nov); any other range with the equally long one before it.
 */
export function previousPeriod({ from, to }: DatePeriod): DatePeriod {
  const length = daysBetween(from, to);
  const nextMonth = firstOfMonth(from, 1);
  if (from.endsWith('-01') && to < nextMonth) {
    const start = firstOfMonth(from, -1);
    const lastDay = addDays(from, -1);
    const sameDay = addDays(start, length);
    // A whole month against the whole month before, whatever their lengths.
    const isWholeMonth = to === addDays(nextMonth, -1);
    return {
      from: start,
      to: isWholeMonth || sameDay > lastDay ? lastDay : sameDay,
    };
  }
  const end = addDays(from, -1);
  return { from: addDays(end, -length), to: end };
}

export function costChange(
  cost: number,
  previousCost: number,
  total: number,
): CostChange {
  return {
    cost: round(cost, 2),
    previousCost: round(previousCost, 2),
    percent: total > 0 ? round((cost / total) * 100, 1) : null,
    changePercent:
      previousCost > 0 ? round((cost / previousCost - 1) * 100, 1) : null,
  };
}

function round(value: number, digits: number): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}
