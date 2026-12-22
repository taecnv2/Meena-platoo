import { SectionCard } from '@/components/SectionCard'
import { formatCalendarDate } from '@/utils/calendarDate'
import { formatCurrency } from '@/utils/format'

/** Each day's cost as a row with a bar, so the numbers and the shape read together. */
export function DailyCostCard({ trend }: { trend: Array<{ date: string; cost: number }> }) {
  const highest = Math.max(...trend.map((point) => point.cost), 0)
  return (
    <SectionCard title="ต้นทุนรายวัน">
      {trend.length === 0 ? (
        <p className="text-sm text-text-secondary">ไม่มีข้อมูล</p>
      ) : (
        <ul className="flex flex-col gap-1.5 text-sm">
          {trend.map((point) => (
            <li key={point.date} className="grid grid-cols-[6.5rem_1fr_7.5rem] items-center gap-3">
              <span className="text-text-secondary">{formatCalendarDate(point.date)}</span>
              <span className="h-2.5" aria-hidden>
                <span
                  className="block h-full rounded-r-sm bg-primary"
                  style={{ width: `${highest > 0 ? Math.max(0, (point.cost / highest) * 100) : 0}%` }}
                />
              </span>
              <span className="num text-right font-medium text-text-primary">{formatCurrency(point.cost)}</span>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  )
}
