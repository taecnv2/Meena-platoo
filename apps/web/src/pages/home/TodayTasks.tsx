import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { HomeInsight } from '@/api/endpoints/insights'
import { Badge, type BadgeColor } from '@/components/Badge'
import { useIngredientNames, useZones } from '@/hooks/useMasterData'
import { formatShortDate } from '@/utils/calendarDate'
import { formatCurrency, formatNumber } from '@/utils/format'

interface Task {
  key: string
  to: string
  title: string
  detail: string
  badge: { color: BadgeColor; text: string }
}

function countLink({ zoneId, isRecount, countId, roundId }: HomeInsight['counts'][number]): string {
  if (isRecount) {
    return countId ? `/stock-counts/new?zoneId=${zoneId}&recountOf=${countId}` : '/stock-counts'
  }
  return `/stock-counts/new?zoneId=${zoneId}${roundId ? `&roundId=${roundId}` : ''}`
}

/** "วันนี้ต้องทำ": what is waiting for this person, most pressing first. */
export function TodayTasks({ insight }: { insight: HomeInsight }): ReactNode {
  const { nameOf, quantityOf } = useIngredientNames()
  const { nameOf: zoneName } = useZones()

  const delivered = insight.requisitions.map((row): Task => {
    const isReady = row.status !== 'APPROVED'
    return {
      key: `requisition-${row.id}`,
      to: `/requisitions/${row.id}`,
      title: isReady ? 'รับของจากใบเบิก' : 'ใบเบิกอนุมัติแล้ว',
      detail: `${row.code} · ${isReady ? 'จ่ายแล้ว' : 'กำลังเตรียม'} ${formatNumber(row.itemCount)} รายการ · ${zoneName(row.zoneId)}`,
      badge: isReady
        ? { color: 'success', text: row.status === 'PARTIALLY_FULFILLED' ? 'ของถึงบางส่วน' : 'ของถึงแล้ว' }
        : { color: 'info', text: 'รอรับ' },
    }
  })
  const expiring = insight.expiring.map((row): Task => {
    const isExpired = row.daysLeft < 0
    return {
      key: `lot-${row.lotId}`,
      to: '/inventory/expiry',
      title: isExpired ? `ห้ามใช้ ${nameOf(row.ingredientId)}` : `ใช้ ${nameOf(row.ingredientId)} ก่อน`,
      detail: `${quantityOf(row.ingredientId, row.quantity)} · ${zoneName(row.zoneId)}`,
      badge: isExpired
        ? { color: 'danger', text: 'หมดอายุแล้ว' }
        : {
            color: row.daysLeft <= 1 ? 'warning' : 'gray',
            text: row.daysLeft === 0 ? 'หมดวันนี้' : row.daysLeft === 1 ? 'หมดพรุ่งนี้' : `อีก ${row.daysLeft} วัน`,
          },
    }
  })
  const counts = insight.counts.map(
    (row): Task => ({
      key: `count-${row.zoneId}-${row.countId ?? row.roundId ?? ''}`,
      to: countLink(row),
      title: `${row.isRecount ? 'นับใหม่' : (row.roundName ?? 'นับสต๊อก')} ${zoneName(row.zoneId)}`,
      detail: row.lastCountedOn ? `นับล่าสุด ${formatShortDate(row.lastCountedOn)}` : 'ยังไม่เคยนับ',
      badge: row.isRecount
        ? { color: 'warning', text: 'ขอให้นับใหม่' }
        : row.overdueDays
          ? { color: 'warning', text: `เลย ${formatNumber(row.overdueDays)} วัน` }
          : { color: 'gray', text: 'ถึงรอบนับ' },
    }),
  )
  const { overdue, dueSoon } = insight.bills ?? {}
  const bills: Task[] = []
  if (overdue?.count) {
    bills.push({
      key: 'bills-overdue',
      to: '/purchasing/bills?tab=overdue',
      title: `จ่ายบิล Supplier ${formatNumber(overdue.count)} ใบ`,
      detail: `ค้างจ่าย ${formatCurrency(overdue.amount)}`,
      badge: { color: 'danger', text: 'เลยกำหนด' },
    })
  }
  if (dueSoon?.count) {
    bills.push({
      key: 'bills-due-soon',
      to: '/purchasing/bills',
      title: `เตรียมจ่ายบิล ${formatNumber(dueSoon.count)} ใบ`,
      detail: `ค้างจ่าย ${formatCurrency(dueSoon.amount)}`,
      badge: { color: 'warning', text: 'ครบใน 7 วัน' },
    })
  }
  const tasks = [...delivered, ...expiring, ...counts, ...bills]
  if (tasks.length === 0) {
    return null
  }

  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="px-1 text-base font-bold text-text-primary">วันนี้ต้องทำ</h2>
      <ul className="flex flex-col gap-2.5">
        {tasks.map((task) => (
          <li key={task.key}>
            <Link to={task.to} className="glass flex min-h-16 items-center gap-3 rounded-2xl px-4 py-3 transition-colors hover:bg-white">
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="font-semibold text-text-primary">{task.title}</span>
                <span className="text-sm text-text-secondary">{task.detail}</span>
              </span>
              <span className="shrink-0">
                <Badge color={task.badge.color}>{task.badge.text}</Badge>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
