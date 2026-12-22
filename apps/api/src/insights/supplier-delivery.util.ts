import { businessDate } from '../common/utils/business-date.util';

export interface DeliveryOrder {
  status: string;
  expectedOn?: string | null;
  completedAt?: Date | null;
  lastReceivedAt?: Date | null;
  shortageClosedAt?: Date | null;
}

export type DeliveryResult = 'ON_TIME' | 'LATE' | 'OVERDUE' | 'WAITING' | null;

/** The day the last goods came; older orders only know when they were completed. */
export function deliveredOn(order: DeliveryOrder): string | null {
  const at = order.lastReceivedAt ?? order.completedAt;
  return order.status === 'RECEIVED' && at ? businessDate(at) : null;
}

/** null when the order never had a delivery date, so there is nothing to judge. */
export function judgeDelivery(
  order: DeliveryOrder,
  today: string,
): DeliveryResult {
  if (!order.expectedOn) {
    return null;
  }
  const delivered = deliveredOn(order);
  if (delivered) {
    return delivered <= order.expectedOn ? 'ON_TIME' : 'LATE';
  }
  if (!['APPROVED', 'PARTIALLY_RECEIVED'].includes(order.status)) {
    return null;
  }
  return order.expectedOn < today ? 'OVERDUE' : 'WAITING';
}

export interface OnTimeRecord {
  judged: number;
  onTime: number;
  percent: number | null;
}

/** Orders still within their date don't count yet; overdue ones already count as late. */
export function onTimeRecord(results: DeliveryResult[]): OnTimeRecord {
  const judged = results.filter(
    (result) => result !== null && result !== 'WAITING',
  );
  const onTime = judged.filter((result) => result === 'ON_TIME').length;
  return {
    judged: judged.length,
    onTime,
    percent:
      judged.length > 0 ? Math.round((onTime / judged.length) * 100) : null,
  };
}
