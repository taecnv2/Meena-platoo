import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { stockCountsApi, type CountScheduleRow } from '@/api/endpoints/stockCounts'
import { Badge, type BadgeColor } from '@/components/Badge'
import { SectionCard } from '@/components/SectionCard'
import { PERMISSIONS } from '@/constants/permissions'
import { useZones } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { formatShortDate } from '@/utils/calendarDate'
import { formatNumber } from '@/utils/format'

function dueBadge({ overdueDays }: CountScheduleRow): { color: BadgeColor; text: string } {
  if (overdueDays === null) {
    return { color: 'warning', text: 'ยังไม่เคยนับ' }
  }
  if (overdueDays > 0) {
    return { color: 'warning', text: `เลย ${formatNumber(overdueDays)} วัน` }
  }
  if (overdueDays === 0) {
    return { color: 'info', text: 'ถึงรอบวันนี้' }
  }
  return { color: 'gray', text: overdueDays === -1 ? 'พรุ่งนี้' : `อีก ${formatNumber(-overdueDays)} วัน` }
}

/** What to count next in each zone. Shows nothing until loaded: the list below works without it. */
export function CountSchedule() {
  const { data } = useQuery({ queryKey: ['stock-counts', 'rounds'], queryFn: stockCountsApi.rounds })
  if (!data || data.schedule.length === 0) {
    return null
  }
  const due = data.schedule.filter((row) => row.isDue)
  const later = data.schedule.filter((row) => !row.isDue)
  return (
    <SectionCard title="รอบตรวจนับ" subtitle="นับอย่างน้อยครึ่งหนึ่งของรายการในรอบ จึงถือว่านับรอบนั้นแล้ว">
      {due.length > 0 ? <ScheduleRows rows={due} /> : <p className="text-sm text-text-secondary">ตอนนี้ไม่มีรอบที่ต้องนับ</p>}
      {later.length > 0 ? (
        <details>
          <summary className="flex min-h-10 cursor-pointer items-center text-sm font-semibold text-primary">
            ดูรอบที่ยังไม่ถึงกำหนด ({formatNumber(later.length)})
          </summary>
          <ScheduleRows rows={later} />
        </details>
      ) : null}
    </SectionCard>
  )
}

function ScheduleRows({ rows }: { rows: CountScheduleRow[] }) {
  const canCount = usePermission(PERMISSIONS.STOCK_COUNT_CREATE)
  const { nameOf: zoneName } = useZones()
  return (
    <ul className="flex flex-col divide-y divide-slate-200/60">
      {rows.map((row) => {
        const badge = dueBadge(row)
        return (
          <li key={`${row.zoneId}-${row.roundId}`} className="flex items-center gap-2 py-2.5 sm:gap-4">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="font-semibold text-text-primary">
                {zoneName(row.zoneId)} · {row.roundName}
              </span>
              <span className="text-sm text-text-secondary">
                ทุก {formatNumber(row.everyDays)} วัน{row.lastCountedOn ? ` · นับล่าสุด ${formatShortDate(row.lastCountedOn)}` : ''}
              </span>
            </span>
            <Badge color={badge.color}>{badge.text}</Badge>
            {canCount ? (
              <Link to={`/stock-counts/new?zoneId=${row.zoneId}&roundId=${row.roundId}`} className="row-action shrink-0 text-primary">
                เริ่มนับ
              </Link>
            ) : null}
          </li>
        )
      })}
    </ul>
  )
}
