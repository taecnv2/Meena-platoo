import { type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { PackageX } from 'lucide-react'
import { Card } from '@/components/Card'
import { LoadingState } from '@/components/LoadingState'
import { EmptyState } from '@/components/EmptyState'
import { formatNumber } from '@/utils/format'
import { cn } from '@/utils/cn'
import { IngredientLink } from '@/components/DetailLink'
import type { DashboardInsights } from '@/types/entities'

function levelColor(ratio: number): string {
  if (ratio < 0.25) return 'bg-red-500'
  if (ratio < 0.6) return 'bg-orange-500'
  if (ratio < 0.9) return 'bg-yellow-500'
  return 'bg-primary'
}

export function LowStockCard({
  insights,
  canOrder,
  canSeeStock,
  failure,
}: {
  insights: DashboardInsights | undefined
  canOrder: boolean
  canSeeStock: boolean
  failure: ReactNode
}) {
  return (
    <Card className="flex min-w-0 flex-col gap-3 p-5 xl:col-span-2">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-base font-bold text-text-primary">ของใกล้หมด · เรียงตามความเร่งด่วน</h2>
        {canSeeStock ? (
          <Link
            to="/inventory/balances"
            className="-my-2 inline-flex min-h-10 shrink-0 items-center rounded-lg px-2 text-sm font-semibold text-primary hover:underline"
          >
            ดูสต๊อกทั้งหมด
          </Link>
        ) : null}
      </div>
      {failure ??
        (!insights ? (
          <LoadingState />
        ) : insights.lowStockItems.length === 0 ? (
          <EmptyState icon={PackageX} title="ไม่มีของต่ำกว่าขั้นต่ำ" description="วัตถุดิบที่ตั้งขั้นต่ำไว้ยังมีพอทุกรายการ" />
        ) : (
          <ul className="flex flex-col divide-y divide-slate-200/70 overflow-hidden rounded-xl bg-white/60">
            {insights.lowStockItems.map((item) => (
              <li key={item.ingredientId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 text-sm">
                <div className="flex min-w-0 basis-full flex-col sm:min-w-40 sm:flex-1 sm:basis-0">
                  <IngredientLink id={item.ingredientId}>{item.name}</IngredientLink>
                  <span className="num text-xs text-text-secondary">{item.code}</span>
                </div>
                <div className="num sm:w-36 sm:text-right">
                  <span className={cn('font-bold', item.totalQuantity <= 0 ? 'text-red-700' : 'text-amber-700')}>
                    {formatNumber(item.totalQuantity)}
                  </span>
                  <span className="text-text-secondary">
                    {' '}
                    / {formatNumber(item.minimumStock)} {item.unitName}
                  </span>
                </div>
                <span
                  className="h-2 min-w-16 flex-1 rounded-full bg-slate-200 sm:w-28 sm:flex-none"
                  role="img"
                  aria-label={`คงเหลือ ${Math.round(item.ratio * 100)}% ของขั้นต่ำ`}
                >
                  <span
                    className={cn('block h-2 rounded-full', levelColor(item.ratio))}
                    style={{ width: `${Math.max(3, Math.min(100, item.ratio * 100))}%` }}
                  />
                </span>
                {canOrder ? (
                  <Link
                    to={`/purchasing/new?ingredientId=${item.ingredientId}`}
                    className="-my-2 inline-flex min-h-10 items-center justify-end font-semibold text-primary sm:w-16 hover:underline"
                  >
                    สั่งซื้อ
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        ))}
    </Card>
  )
}
