import type { PurchaseOrder, PurchaseOrderItem } from '@/types/entities'
import { formatCalendarDate } from '@/utils/calendarDate'
import { formatFactor } from '@/utils/format'

interface LineNames {
  ingredient: (id: string) => string
  unit: (item: PurchaseOrderItem) => string
}

/**
 * The order as a chat message. No prices: chats get forwarded, and the PDF has them. Once part of
 * the goods came it asks only for the rest, so the supplier does not send everything again.
 */
export function buildSupplierMessage(order: PurchaseOrder, names: LineNames): string {
  const isPartlyReceived = order.items.some((item) => item.receivedQuantity > 0)
  const lines = order.items
    .map((item) => ({ item, quantity: Math.round((item.orderedQuantity - item.receivedQuantity) * 10_000) / 10_000 }))
    .filter(({ quantity }) => quantity > 0)
    .map(({ item, quantity }, index) => `${index + 1}. ${names.ingredient(item.ingredientId)} ${formatFactor(quantity)} ${names.unit(item)}`)
  return [
    isPartlyReceived ? 'ร้านมีนาปลาทู ขอตามของที่ยังไม่ได้รับ' : 'ร้านมีนาปลาทู ขอสั่งของ',
    `เลขที่ใบสั่งซื้อ ${order.code}`,
    ...(order.expectedOn ? [`นัดส่ง ${formatCalendarDate(order.expectedOn)}`] : []),
    '',
    ...lines,
    '',
    'รบกวนยืนยันรายการและวันส่งด้วย ขอบคุณ',
  ].join('\n')
}
