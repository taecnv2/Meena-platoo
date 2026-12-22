import { BadRequestException } from '@nestjs/common';
import {
  addDays,
  businessDate,
  firstOfMonth,
  startOfBusinessDate,
  startOfBusinessWeek,
} from '../common/utils/business-date.util';
import { buildDateRangeQuery } from '../common/utils/date-range.util';

export const COMPARISON_PERIOD_TYPES = [
  'TODAY_VS_YESTERDAY',
  'THIS_WEEK_VS_LAST_WEEK',
  'THIS_MONTH_VS_LAST_MONTH',
  'THIS_YEAR_VS_LAST_YEAR',
  'CUSTOM',
] as const;
export type ComparisonPeriodType = (typeof COMPARISON_PERIOD_TYPES)[number];

export interface DateRange {
  from: Date;
  to: Date;
}

/** The dates asked for; a missing start means this month, a missing end means now. */
export function activityRange(
  dateFrom?: string,
  dateTo?: string,
  now = new Date(),
): DateRange {
  const range = buildDateRangeQuery(dateFrom, dateTo);
  return {
    from: range?.$gte ?? startOfBusinessDate(firstOfMonth(businessDate(now))),
    to: range?.$lte ?? now,
  };
}

/** A period so far against the one before it, cut off after the same elapsed time. */
export function comparisonPeriods(
  type: ComparisonPeriodType,
  dateFrom?: string,
  dateTo?: string,
  now = new Date(),
): { current: DateRange; previous: DateRange } {
  if (type === 'CUSTOM') {
    return customPeriods(dateFrom, dateTo);
  }
  const [currentStart, previousStart] = periodStarts(type, businessDate(now));
  const from = startOfBusinessDate(currentStart);
  const previousFrom = startOfBusinessDate(previousStart);
  const elapsedMs = now.getTime() - from.getTime();
  return {
    current: { from, to: now },
    previous: {
      from: previousFrom,
      to: new Date(previousFrom.getTime() + elapsedMs),
    },
  };
}

function periodStarts(
  type: Exclude<ComparisonPeriodType, 'CUSTOM'>,
  today: string,
): [current: string, previous: string] {
  switch (type) {
    case 'TODAY_VS_YESTERDAY':
      return [today, addDays(today, -1)];
    case 'THIS_WEEK_VS_LAST_WEEK': {
      const monday = startOfBusinessWeek(today);
      return [monday, addDays(monday, -7)];
    }
    case 'THIS_MONTH_VS_LAST_MONTH':
      return [firstOfMonth(today), firstOfMonth(today, -1)];
    case 'THIS_YEAR_VS_LAST_YEAR': {
      const year = Number(today.slice(0, 4));
      return [`${year}-01-01`, `${year - 1}-01-01`];
    }
  }
}

function customPeriods(
  dateFrom?: string,
  dateTo?: string,
): { current: DateRange; previous: DateRange } {
  const range = buildDateRangeQuery(dateFrom, dateTo);
  if (!range?.$gte || !range.$lte) {
    throw new BadRequestException(
      'ต้องระบุ dateFrom และ dateTo สำหรับช่วงเวลาแบบกำหนดเอง',
    );
  }
  const from = range.$gte;
  const durationMs = range.$lte.getTime() - from.getTime();
  return {
    current: { from, to: range.$lte },
    previous: {
      from: new Date(from.getTime() - durationMs),
      to: new Date(from.getTime() - 1),
    },
  };
}
