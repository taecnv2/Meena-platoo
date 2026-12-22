import { endOfBusinessDate, startOfBusinessDate } from './business-date.util';

/**
 * Builds a Mongo createdAt range filter from date-only strings ('YYYY-MM-DD'), inclusive of the
 * whole Thai day on both ends.
 */
export function buildDateRangeQuery(
  dateFrom?: string,
  dateTo?: string,
): { $gte?: Date; $lte?: Date } | undefined {
  if (!dateFrom && !dateTo) {
    return undefined;
  }
  return {
    ...(dateFrom ? { $gte: startOfBusinessDate(dateFrom) } : {}),
    ...(dateTo ? { $lte: endOfBusinessDate(dateTo) } : {}),
  };
}
