import type { SupplierPrice } from '@/api/endpoints/procurement'
import { PriceChange } from '@/components/PriceChange'
import { formatShortDateTime } from '@/utils/calendarDate'
import { formatCurrency } from '@/utils/format'

interface LastPriceHintProps {
  /** Prices per base unit, from purchases in the last 180 days. */
  prices: SupplierPrice[]
  supplierId: string
  supplierName: (id: string) => string
  /** Base units in one ordered unit. */
  factor: number
  /** Price typed in, per ordered unit. */
  unitCost: number | undefined
  onUse: (unitCost: number) => void
}

/** What this item cost last time, so an odd price is noticed before the order goes out. */
export function LastPriceHint({ prices, supplierId, supplierName, factor, unitCost, onUse }: LastPriceHintProps) {
  const inUnit = (cost: number) => Math.round(cost * factor * 100) / 100
  const own = prices.find((price) => price.supplierId === supplierId)
  const others = prices.filter((price) => price.supplierId !== supplierId)
  const cheapest = others.reduce<SupplierPrice | null>((best, price) => (!best || price.lastCost < best.lastCost ? price : best), null)
  const isWorthNaming = cheapest && (!own || cheapest.lastCost < own.lastCost)

  if (!own && !cheapest) {
    return <p className="text-sm text-text-secondary">ยังไม่มีราคาซื้อใน 180 วันที่ผ่านมา</p>
  }
  return (
    <div className="flex flex-col gap-1 text-sm text-text-secondary">
      {own ? (
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span>
            ซื้อเจ้านี้ล่าสุด <b className="num text-text-primary">{formatCurrency(inUnit(own.lastCost))}</b> ({formatShortDateTime(own.lastAt)})
          </span>
          <PriceChange current={unitCost} previous={inUnit(own.lastCost)} />
          {unitCost ? null : (
            <button type="button" className="row-action text-primary" onClick={() => onUse(inUnit(own.lastCost))}>
              ใช้ราคานี้
            </button>
          )}
        </div>
      ) : null}
      {isWorthNaming ? (
        <span>
          {own ? '' : 'ยังไม่เคยซื้อเจ้านี้ · '}
          {supplierName(cheapest.supplierId)} ขาย <b className="num text-text-primary">{formatCurrency(inUnit(cheapest.lastCost))}</b>
          {own ? ' ถูกกว่าเจ้านี้' : ''}
        </span>
      ) : null}
    </div>
  )
}
