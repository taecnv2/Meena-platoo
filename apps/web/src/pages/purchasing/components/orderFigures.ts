import type { PurchaseOrder } from '@/types/entities'
import { formatShortDate } from '@/utils/calendarDate'

type OrderLines = Pick<PurchaseOrder, 'items'>

export function orderTotal({ items }: OrderLines): number {
  return items.reduce((sum, item) => sum + item.orderedQuantity * item.unitCost, 0)
}

/** 0-100 by value, by lines when nothing has a price. Mirrors the API's order-progress.util.ts. */
export function receivedPercent({ items }: OrderLines): number {
  const share = (item: PurchaseOrder['items'][number]) =>
    item.orderedQuantity > 0 ? Math.min(1, item.receivedQuantity / item.orderedQuantity) : 1
  const total = orderTotal({ items })
  const ratio =
    total > 0
      ? items.reduce((sum, item) => sum + item.orderedQuantity * item.unitCost * share(item), 0) / total
      : items.reduce((sum, item) => sum + share(item), 0) / Math.max(1, items.length)
  if (ratio >= 1) return 100
  if (ratio <= 0) return 0
  return Math.min(99, Math.max(1, Math.round(ratio * 100)))
}

export const isWaiting = (order: Pick<PurchaseOrder, 'status'>): boolean =>
  order.status === 'APPROVED' || order.status === 'PARTIALLY_RECEIVED'

/** The Bangkok day the last goods came ('YYYY-MM-DD'), once the order is finished. */
export function deliveredOn(order: PurchaseOrder): string | null {
  const at = order.lastReceivedAt ?? order.completedAt
  if (order.status !== 'RECEIVED' || !at) {
    return null
  }
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date(at))
}

/** "นัดส่ง 24 ธ.ค. · เลื่อนมา 1 ครั้ง" for the order's page. */
export function describeDueDate(order: PurchaseOrder): string {
  if (!order.expectedOn) {
    return 'ยังไม่ได้ตั้งวันนัดส่ง'
  }
  const moved = order.rescheduleCount ? ` (เลื่อนมา ${order.rescheduleCount} ครั้ง)` : ''
  return `นัดส่ง ${formatShortDate(order.expectedOn)}${moved}`
}
