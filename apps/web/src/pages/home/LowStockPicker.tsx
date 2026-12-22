import { useState } from 'react'
import type { HomeInsight } from '@/api/endpoints/insights'
import { Card } from '@/components/Card'
import { LinkButton } from '@/components/LinkButton'
import { useIngredientNames, useZones } from '@/hooks/useMasterData'
import type { RequisitionPrefill } from '@/types/navigation'
import { cn } from '@/utils/cn'
import { formatNumber } from '@/utils/format'

type LowStockRow = HomeInsight['lowStock'][number]

/** What the zone is about to run out of; ticked rows go straight into a new requisition. */
export function LowStockPicker({ rows }: { rows: LowStockRow[] }) {
  const { nameOf, quantityOf } = useIngredientNames()
  const { nameOf: zoneName } = useZones()
  // A requisition is for one zone, so ticking an item in another zone starts over there.
  const [picked, setPicked] = useState<{ zoneId: string; ids: string[] }>({ zoneId: '', ids: [] })
  const zoneIds = [...new Set(rows.map((row) => row.zoneId))]
  const isPicked = (row: LowStockRow) => row.zoneId === picked.zoneId && picked.ids.includes(row.ingredientId)
  const pickedRows = rows.filter(isPicked)

  const toggle = (row: LowStockRow) =>
    setPicked((current) => {
      if (current.zoneId !== row.zoneId) {
        return { zoneId: row.zoneId, ids: [row.ingredientId] }
      }
      return {
        zoneId: row.zoneId,
        ids: current.ids.includes(row.ingredientId)
          ? current.ids.filter((id) => id !== row.ingredientId)
          : [...current.ids, row.ingredientId],
      }
    })

  if (rows.length === 0) {
    return null
  }
  const prefill: RequisitionPrefill = {
    toZoneId: picked.zoneId,
    items: pickedRows.map((row) => ({ ingredientId: row.ingredientId, quantity: row.suggestedQuantity })),
  }

  return (
    <section className="flex flex-col gap-2.5">
      {zoneIds.map((zoneId) => (
        <div key={zoneId} className="flex flex-col gap-2.5">
          <h2 className="px-1 text-base font-bold text-text-primary">ใกล้หมดใน {zoneName(zoneId)}</h2>
          <Card className="divide-y divide-slate-200/70 px-4">
            {rows
              .filter((row) => row.zoneId === zoneId)
              .map((row) => (
                <label key={row.ingredientId} className="flex min-h-14 cursor-pointer items-center gap-3 py-2.5">
                  <input type="checkbox" className="size-5 shrink-0 accent-primary" checked={isPicked(row)} onChange={() => toggle(row)} />
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-semibold text-text-primary">{nameOf(row.ingredientId)}</span>
                    <span className="text-sm text-text-secondary">
                      เหลือ {quantityOf(row.ingredientId, row.quantity)}
                      {row.minimumStock ? ` ขั้นต่ำ ${formatNumber(row.minimumStock)}` : ''} คลังมี {formatNumber(row.warehouseQuantity)}
                    </span>
                  </span>
                  <span className={cn('shrink-0 text-sm font-semibold', row.quantity <= 0 ? 'text-red-700' : 'text-amber-700')}>
                    {row.quantity <= 0
                      ? 'หมดแล้ว'
                      : row.minimumStock && row.quantity <= row.minimumStock && (row.daysLeft === null || row.daysLeft > 2)
                        ? 'ถึงขั้นต่ำ'
                        : row.daysLeft === null
                          ? 'ใกล้หมด'
                          : row.daysLeft < 1
                            ? 'ไม่ถึง 1 วัน'
                            : `${formatNumber(row.daysLeft)} วัน`}
                  </span>
                </label>
              ))}
          </Card>
        </div>
      ))}
      {pickedRows.length > 0 ? (
        <div className="glass-strong sticky bottom-0 z-20 rounded-2xl p-3">
          <LinkButton to="/requisitions/new" state={prefill} size="lg" className="w-full">
            เบิก {formatNumber(pickedRows.length)} รายการที่เลือก
          </LinkButton>
        </div>
      ) : null}
    </section>
  )
}
