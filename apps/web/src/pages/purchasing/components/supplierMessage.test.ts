import { expect, it } from 'vitest'
import type { PurchaseOrder } from '@/types/entities'
import { buildSupplierMessage } from './supplierMessage'

const names = {
  ingredient: (id: string) => ({ fish: 'ปลาทู', soda: 'โซดา' })[id] ?? '-',
  unit: (item: { unit: string }) => ({ KG: 'กก.', CASE: 'ลัง' })[item.unit] ?? item.unit,
}

function order(received: [number, number], expectedOn: string | null = '2026-12-25'): PurchaseOrder {
  return {
    code: 'PO-2026-0012',
    expectedOn,
    remark: 'เจ้านี้ชอบส่งช้า',
    items: [
      { ingredientId: 'fish', orderedQuantity: 10.125, receivedQuantity: received[0], unit: 'KG', unitCost: 120 },
      { ingredientId: 'soda', orderedQuantity: 3, receivedQuantity: received[1], unit: 'CASE', unitCost: 199 },
    ],
  } as PurchaseOrder
}

it('lists what to send, without prices or the internal remark', () => {
  expect(buildSupplierMessage(order([0, 0]), names)).toBe(
    [
      'ร้านมีนาปลาทู ขอสั่งของ',
      'เลขที่ใบสั่งซื้อ PO-2026-0012',
      'นัดส่ง 25 ธ.ค. 2569',
      '',
      '1. ปลาทู 10.125 กก.',
      '2. โซดา 3 ลัง',
      '',
      'รบกวนยืนยันรายการและวันส่งด้วย ขอบคุณ',
    ].join('\n'),
  )
})

it('asks only for what is missing after a partial delivery', () => {
  const message = buildSupplierMessage(order([10.025, 3]), names)
  expect(message).toContain('ขอตามของที่ยังไม่ได้รับ')
  expect(message).toContain('1. ปลาทู 0.1 กก.')
  expect(message).not.toContain('โซดา')
})

it('leaves the delivery date out when there is none', () => {
  expect(buildSupplierMessage(order([0, 0], null), names)).not.toContain('นัดส่ง')
})
