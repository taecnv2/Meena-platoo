import { SectionCard } from '@/components/SectionCard'
import { today } from '@/utils/calendarDate'
import { cn } from '@/utils/cn'
import { formatNumber, formatQuantity } from '@/utils/format'
import { WEEKDAY_NAMES, WEEKDAY_SHORT, weekdayIndex } from '@/utils/weekdayUsage'

/** How much is normally used on each weekday. Every bar carries its number, so it reads without hovering. */
export function WeekdayUsageCard({ usage, unit }: { usage: number[]; unit: string }) {
  const highest = Math.max(...usage)
  const todayIndex = weekdayIndex(today())
  return (
    <SectionCard title="ใช้มากวันไหน" subtitle={`คาดว่าทั้งร้านใช้ต่อวัน (${unit}) จากการใช้จริงไม่เกิน 8 สัปดาห์ ไม่รวมของเสีย`}>
      <ul className="grid grid-cols-7 gap-1.5 sm:gap-3">
        {usage.map((quantity, day) => (
          <li
            key={WEEKDAY_NAMES[day]}
            title={`วัน${WEEKDAY_NAMES[day]} ${formatQuantity(quantity, unit)}`}
            className="flex min-w-0 flex-col items-center gap-1"
          >
            <span className="flex h-32 w-full flex-col items-center justify-end gap-1 border-b border-slate-300">
              <span className="num text-xs text-text-primary">{formatNumber(quantity)}</span>
              <span
                aria-hidden
                className="w-full max-w-8 rounded-t bg-primary"
                style={{ height: `${highest > 0 ? (quantity / highest) * 80 : 0}%` }}
              />
            </span>
            <span className={cn('text-xs', day === todayIndex ? 'font-bold text-text-primary' : 'text-text-secondary')}>
              <span aria-hidden>{WEEKDAY_SHORT[day]}</span>
              <span className="sr-only">วัน{WEEKDAY_NAMES[day]}</span>
            </span>
            {day === todayIndex ? <span className="text-xs font-bold text-text-primary">วันนี้</span> : null}
          </li>
        ))}
      </ul>
    </SectionCard>
  )
}
