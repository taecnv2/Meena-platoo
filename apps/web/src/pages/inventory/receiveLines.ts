import type { Ingredient, PurchaseOrder, Unit } from '@/types/entities'
import { addDays, today } from '@/utils/calendarDate'
import { formatNumber } from '@/utils/format'

/** One item of a delivery as typed; numbers stay text so a blank box is not a zero. */
export interface ReceiveLine {
  ingredientId: string
  unitId: string
  quantity: string
  unitCost: string
  weight: string
  remark: string
  /** Fresh goods; undefined = the usual shelf life counted from today. */
  expiresOn?: string
  /** Set on lines that come from the purchase order: what is still to arrive, in the ordered unit. */
  ordered?: { remaining: number; unitName: string; factor: number }
}

const round = (value: number) => Math.round(value * 10000) / 10000

export const isBadAmount = (text: string) => text.trim() !== '' && !(Number(text) >= 0)

/** What an order is still waiting for, prefilled as if all of it arrived at the ordered price. */
export function orderToLines(order: PurchaseOrder, units: Unit[]): ReceiveLine[] {
  const unitById = new Map(units.map((unit) => [unit._id, unit]))
  const unitByCode = new Map(units.map((unit) => [unit.code, unit]))
  return order.items
    .filter((item) => item.receivedQuantity < item.orderedQuantity)
    .map((item) => {
      const unit = (item.unitId ? unitById.get(item.unitId) : undefined) ?? unitByCode.get(item.unit)
      const remaining = round(item.orderedQuantity - item.receivedQuantity)
      return {
        ingredientId: item.ingredientId,
        unitId: unit?._id ?? '',
        quantity: String(remaining),
        unitCost: String(item.unitCost),
        weight: '',
        remark: '',
        ordered: { remaining, unitName: unit?.name ?? item.unit, factor: item.conversionFactor ?? 1 },
      }
    })
}

export function quantityError(line: ReceiveLine): string | undefined {
  const value = Number(line.quantity)
  // On an order, blank or 0 simply means "did not arrive this time".
  if (line.ordered) {
    if (isBadAmount(line.quantity)) return 'ต้องไม่ติดลบ'
    return value > line.ordered.remaining ? `เกินที่ค้างรับ (${formatNumber(line.ordered.remaining)})` : undefined
  }
  return value > 0 ? undefined : 'ใส่จำนวนที่มากกว่า 0'
}

/** '' = the date was cleared; null = this ingredient has no expiry date. */
export function expiryOf(line: ReceiveLine, ingredient: Ingredient | undefined): string | null {
  if (!ingredient?.trackExpiry) {
    return null
  }
  return line.expiresOn ?? (ingredient.shelfLifeDays ? addDays(today(), ingredient.shelfLifeDays) : '')
}

export function expiryError(line: ReceiveLine, ingredient: Ingredient | undefined): string | undefined {
  const date = expiryOf(line, ingredient)
  if (date === null || (line.ordered && !(Number(line.quantity) > 0))) return undefined
  if (!date) return 'ใส่วันหมดอายุ'
  return date < today() ? 'วันนี้ผ่านไปแล้ว' : undefined
}

/** Ordered items that arrived short (or not at all), with how much is missing. */
export function findShortLines(orderLines: ReceiveLine[], lines: ReceiveLine[]): Array<ReceiveLine & { missing: number }> {
  return orderLines.flatMap((orderLine) => {
    const line = lines.find((row) => row.ingredientId === orderLine.ingredientId)
    const missing = round((orderLine.ordered?.remaining ?? 0) - (Number(line?.quantity) || 0))
    return missing > 0 ? [{ ...orderLine, missing }] : []
  })
}

export const lineTotal = (line: ReceiveLine) => (Number(line.quantity) || 0) * (Number(line.unitCost) || 0)
