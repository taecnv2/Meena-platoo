import { type ReactNode } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Card } from '@/components/Card'
import { LoadingState } from '@/components/LoadingState'
import { EmptyState } from '@/components/EmptyState'
import { formatCurrency } from '@/utils/format'
import { cn } from '@/utils/cn'
import type { DashboardInsights } from '@/types/entities'
import { compactBaht, shortDate, TREND_RANGES } from './chartFormat'

export function TrendCard({
  insights,
  days,
  onDaysChange,
  failure,
}: {
  insights: DashboardInsights | undefined
  days: (typeof TREND_RANGES)[number]
  onDaysChange: (days: (typeof TREND_RANGES)[number]) => void
  failure: ReactNode
}) {
  const hasData = insights?.trend.some((point) => point.inValue || point.outValue || point.wasteValue)
  return (
    <Card className="flex min-w-0 flex-col gap-3 p-5 xl:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-text-primary">มูลค่าความเคลื่อนไหว · {days} วันล่าสุด</h2>
          <p className="text-xs text-text-secondary">ไม่นับการโอนระหว่างโซน</p>
        </div>
        <div role="group" aria-label="ช่วงเวลา" className="flex gap-1 rounded-xl bg-slate-100/80 p-1">
          {TREND_RANGES.map((range) => (
            <button
              key={range}
              type="button"
              aria-pressed={range === days}
              onClick={() => onDaysChange(range)}
              className={cn(
                'num h-10 rounded-lg px-3 text-sm font-semibold transition-colors',
                range === days ? 'bg-white text-primary shadow-sm' : 'text-slate-600 hover:text-slate-900',
              )}
            >
              {range} วัน
            </button>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-4 text-xs text-slate-600">
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-primary" />
          รับเข้า
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-violet" />
          ใช้ออก
        </span>
        <span className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-orange-500" />
          ของเสีย
        </span>
      </div>
      {failure ??
        (!insights ? (
          <LoadingState />
        ) : !hasData ? (
          <EmptyState title="ยังไม่มีความเคลื่อนไหวในช่วงนี้" description="เมื่อมีการรับของ จ่ายของ หรือของเสีย กราฟจะแสดงที่นี่" />
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={insights.trend} margin={{ left: 4, right: 8, top: 8, bottom: 0 }}>
                <defs>
                  <linearGradient id="trend-in" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0" stopColor="#2563eb" stopOpacity={0.3} />
                    <stop offset="1" stopColor="#2563eb" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="date"
                  tickFormatter={(value: string) => shortDate.format(new Date(`${value}T00:00:00`))}
                  tick={{ fontSize: 12, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                  minTickGap={24}
                />
                <YAxis tickFormatter={compactBaht} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} width={56} />
                <Tooltip
                  contentStyle={{ borderRadius: 12, border: '1px solid #e2e8f0', boxShadow: '0 10px 30px -10px rgba(30,64,175,.3)' }}
                  labelFormatter={(value) => shortDate.format(new Date(`${String(value)}T00:00:00`))}
                  formatter={(value, name) => [formatCurrency(Number(value)), String(name)]}
                />
                <Area type="monotone" dataKey="inValue" name="รับเข้า" stroke="#2563eb" strokeWidth={2.5} fill="url(#trend-in)" />
                <Area
                  type="monotone"
                  dataKey="outValue"
                  name="ใช้ออก"
                  stroke="#7c3aed"
                  strokeWidth={2}
                  strokeDasharray="6 5"
                  fill="transparent"
                />
                <Area type="monotone" dataKey="wasteValue" name="ของเสีย" stroke="#f97316" strokeWidth={2} fill="transparent" />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ))}
    </Card>
  )
}
