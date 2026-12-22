import { type ReactNode } from 'react'
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts'
import { Card } from '@/components/Card'
import { LoadingState } from '@/components/LoadingState'
import { EmptyState } from '@/components/EmptyState'
import { formatCurrency } from '@/utils/format'
import type { DashboardInsights } from '@/types/entities'
import { compactBaht, ZONE_COLORS } from './chartFormat'

export function ZoneCard({ insights, failure }: { insights: DashboardInsights | undefined; failure: ReactNode }) {
  const zones = insights?.stockByZone ?? []
  const total = zones.reduce((sum, zone) => sum + zone.value, 0)
  return (
    <Card className="flex min-w-0 flex-col gap-4 p-5">
      <h2 className="text-base font-bold text-text-primary">มูลค่าสต๊อกตามโซน</h2>
      {failure ??
        (!insights ? (
          <LoadingState />
        ) : total <= 0 ? (
          <EmptyState title="ยังไม่มีสต๊อกที่มีมูลค่า" />
        ) : (
          <div className="flex flex-wrap items-center gap-5">
            <div className="relative size-36 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={zones} dataKey="value" nameKey="zoneName" innerRadius="68%" outerRadius="100%" paddingAngle={2} stroke="none">
                    {zones.map((zone, index) => (
                      <Cell key={zone.zoneId} fill={ZONE_COLORS[index % ZONE_COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(value, name) => [formatCurrency(Number(value)), String(name)]} />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-[11px] text-text-secondary">ทั้งร้าน</span>
                <span className="num text-sm font-bold">{compactBaht(total)}</span>
              </div>
            </div>
            <ul className="flex min-w-36 flex-1 flex-col gap-2.5 text-sm">
              {zones.map((zone, index) => (
                <li key={zone.zoneId} className="flex items-center gap-2">
                  <span className="size-2.5 shrink-0 rounded" style={{ backgroundColor: ZONE_COLORS[index % ZONE_COLORS.length] }} />
                  <span className="flex-1 truncate">{zone.zoneName}</span>
                  <span className="num font-bold">{Math.round((zone.value / total) * 100)}%</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </Card>
  )
}
