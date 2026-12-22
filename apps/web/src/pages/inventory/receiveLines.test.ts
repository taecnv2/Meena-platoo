import { describe, expect, it } from 'vitest'
import type { Ingredient, PurchaseOrder, Unit } from '@/types/entities'
import { addDays, today } from '@/utils/calendarDate'
import { expiryError, expiryOf, findShortLines, lineTotal, orderToLines, quantityError, type ReceiveLine } from './receiveLines'

const line = (patch: Partial<ReceiveLine>): ReceiveLine => ({
  ingredientId: 'fish',
  unitId: 'kg',
  quantity: '',
  unitCost: '',
  weight: '',
  remark: '',
  ...patch,
})
const ordered = { remaining: 5, unitName: 'ลัง', factor: 12 }
const units = [{ _id: 'u1', code: 'CASE', name: 'ลัง' }] as unknown as Unit[]
const fresh = { trackExpiry: true, shelfLifeDays: 3 } as unknown as Ingredient

describe('orderToLines', () => {
  it('lists only what is still to arrive, prefilled with the ordered price', () => {
    const order = {
      items: [
        { ingredientId: 'a', orderedQuantity: 0.3, receivedQuantity: 0.1, unit: 'CASE', unitCost: 40, conversionFactor: 12 },
        { ingredientId: 'b', orderedQuantity: 2, receivedQuantity: 2, unit: 'CASE', unitCost: 1 },
      ],
    } as unknown as PurchaseOrder
    expect(orderToLines(order, units)).toEqual([
      expect.objectContaining({
        ingredientId: 'a',
        unitId: 'u1',
        quantity: '0.2',
        unitCost: '40',
        ordered: { remaining: 0.2, unitName: 'ลัง', factor: 12 },
      }),
    ])
  })
})

describe('quantityError', () => {
  it('lets an ordered item be blank, but not more than is outstanding', () => {
    expect(quantityError(line({ ordered }))).toBeUndefined()
    expect(quantityError(line({ ordered, quantity: '5' }))).toBeUndefined()
    expect(quantityError(line({ ordered, quantity: '6' }))).toContain('เกินที่ค้างรับ')
    expect(quantityError(line({ ordered, quantity: '-1' }))).toBe('ต้องไม่ติดลบ')
  })
  it('needs a positive quantity for anything added by hand', () => {
    expect(quantityError(line({}))).toBeDefined()
    expect(quantityError(line({ quantity: '0.5' }))).toBeUndefined()
  })
})

describe('expiry', () => {
  it('suggests the usual shelf life, and asks when it was cleared or has passed', () => {
    expect(expiryOf(line({}), fresh)).toBe(addDays(today(), 3))
    expect(expiryError(line({ quantity: '1' }), fresh)).toBeUndefined()
    expect(expiryError(line({ quantity: '1', expiresOn: '' }), fresh)).toBe('ใส่วันหมดอายุ')
    expect(expiryError(line({ quantity: '1', expiresOn: '2020-01-01' }), fresh)).toBe('วันนี้ผ่านไปแล้ว')
  })
  it('is not asked for goods without one, or that did not arrive', () => {
    expect(expiryOf(line({}), { trackExpiry: false } as unknown as Ingredient)).toBeNull()
    expect(expiryError(line({ ordered, expiresOn: '' }), fresh)).toBeUndefined()
  })
})

describe('totals', () => {
  it('finds what is short of the order', () => {
    const wanted = [line({ ordered }), line({ ingredientId: 'b', ordered })]
    const short = findShortLines(wanted, [line({ quantity: '5' }), line({ ingredientId: 'b', quantity: '1.5' })])
    expect(short.map((row) => [row.ingredientId, row.missing])).toEqual([['b', 3.5]])
  })
  it('multiplies quantity by price, blank meaning zero', () => {
    expect(lineTotal(line({ quantity: '2', unitCost: '12.5' }))).toBe(25)
    expect(lineTotal(line({ quantity: '2' }))).toBe(0)
  })
})
