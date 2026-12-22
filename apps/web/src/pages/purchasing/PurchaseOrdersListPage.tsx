import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useSearchParams } from 'react-router-dom'
import { Plus } from 'lucide-react'
import { purchasingApi } from '@/api/endpoints/purchasing'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { Card } from '@/components/Card'
import { ChipGroup } from '@/components/ChipGroup'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { DateRangeFilter } from '@/components/DateRangeFilter'
import { LinkButton } from '@/components/LinkButton'
import { PageHeader } from '@/components/PageHeader'
import { Select } from '@/components/Select'
import { StatusTile } from '@/components/StatusTile'
import { PURCHASE_ORDER_STATUS_COLOR, PURCHASE_ORDER_STATUS_LABEL, purchaseOrderBadgeLabel } from '@/constants/labels'
import { PERMISSIONS } from '@/constants/permissions'
import { useIngredientNames, useSuppliers } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { useUserNames } from '@/hooks/useUserNames'
import { PURCHASE_ORDER_STATUSES, type PurchaseOrder, type PurchaseOrderStatus } from '@/types/entities'
import { daysBetween, formatShortDate, formatShortDateTime, today } from '@/utils/calendarDate'
import type { DateRangeValue } from '@/utils/dateRange'
import { formatCurrency, formatNumber } from '@/utils/format'
import { RescheduleModal } from './components/RescheduleModal'
import { deliveredOn, isWaiting, orderTotal, receivedPercent } from './components/orderFigures'

const TABS = [
  { value: 'all', label: 'ทั้งหมด' },
  { value: 'waiting', label: 'รอของ' },
  { value: 'overdue', label: 'เลยนัด' },
  { value: 'pending', label: 'รออนุมัติ' },
] as const
type Tab = (typeof TABS)[number]['value']

const OVERDUE_SHOWN = 3

export function PurchaseOrdersListPage() {
  const canCreate = usePermission(PERMISSIONS.PURCHASING_CREATE)
  const [params, setParams] = useSearchParams()
  const [statusFilter, setStatusFilter] = useState<PurchaseOrderStatus | ''>('')
  const [dateRange, setDateRange] = useState<DateRangeValue>({ dateFrom: null, dateTo: null })
  const [rescheduling, setRescheduling] = useState<PurchaseOrder | null>(null)
  const { rows: suppliers, byId: supplierById, nameOf: supplierName } = useSuppliers()
  const { nameOf: ingredientName } = useIngredientNames()
  const userNames = useUserNames()

  const tab: Tab = TABS.find((item) => item.value === params.get('tab'))?.value ?? 'all'
  const supplierFilter = params.get('supplierId') ?? ''
  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params)
    if (value) {
      next.set(key, value)
    } else {
      next.delete(key)
    }
    setParams(next, { replace: true })
  }
  const setTab = (value: Tab) => setParam('tab', value === 'all' ? '' : value)

  const filter = {
    status: tab === 'pending' ? ('PENDING' as const) : tab === 'all' ? statusFilter || undefined : undefined,
    view: tab === 'waiting' ? ('WAITING' as const) : tab === 'overdue' ? ('OVERDUE' as const) : undefined,
    supplierId: supplierFilter || undefined,
    dateFrom: dateRange.dateFrom ?? undefined,
    dateTo: dateRange.dateTo ?? undefined,
  }
  const { data: summary } = useQuery({ queryKey: ['purchasing', 'summary'], queryFn: purchasingApi.summary })
  const { data: orders, isLoading, error, refetch } = useQuery({
    queryKey: ['purchasing', 'list', filter],
    queryFn: () => purchasingApi.list(filter),
  })
  const { data: overdue } = useQuery({
    queryKey: ['purchasing', 'list', { view: 'OVERDUE' }],
    queryFn: () => purchasingApi.list({ view: 'OVERDUE' }),
    enabled: (summary?.overdue.count ?? 0) > 0,
  })
  const overdueOrders = summary?.overdue.count
    ? [...(overdue ?? [])].sort((a, b) => (a.expectedOn ?? '').localeCompare(b.expectedOn ?? ''))
    : []

  const columns: Array<DataTableColumn<PurchaseOrder>> = [
    {
      key: 'code',
      header: 'ใบสั่งซื้อ',
      render: (row) => (
        <span className="flex flex-col">
          <Link to={`/purchasing/${row._id}`} className="font-medium text-primary hover:underline">
            {row.code}
          </Link>
          <span className="text-xs text-text-secondary">
            {supplierName(row.supplierId)} · {formatNumber(row.items.length)} รายการ
          </span>
        </span>
      ),
    },
    {
      key: 'by',
      header: 'สั่งโดย',
      render: (row) => (
        <span className="flex flex-col">
          {userNames.get(row.createdBy) ?? '-'}
          <span className="text-xs text-text-secondary">{formatShortDateTime(row.createdAt)}</span>
        </span>
      ),
    },
    { key: 'approver', header: 'อนุมัติโดย', render: (row) => (row.approvedBy ? (userNames.get(row.approvedBy) ?? '-') : '-') },
    { key: 'due', header: 'นัดส่ง', render: (row) => <DueCell order={row} /> },
    { key: 'total', header: 'ยอดเงิน', className: 'num', render: (row) => <b>{formatCurrency(orderTotal(row))}</b> },
    { key: 'received', header: 'รับแล้ว', render: (row) => <ReceivedBar percent={receivedPercent(row)} /> },
    {
      key: 'status',
      header: 'สถานะ',
      render: (row) => <Badge color={PURCHASE_ORDER_STATUS_COLOR[row.status]}>{purchaseOrderBadgeLabel(row)}</Badge>,
    },
  ]

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="รายการใบสั่งซื้อ"
        description="ยอดเงิน วันนัดส่ง และรับของไปแล้วเท่าไร"
        actions={
          canCreate ? (
            <LinkButton to="/purchasing/new">
              <Plus className="size-4" /> สร้างใบสั่งซื้อ
            </LinkButton>
          ) : undefined
        }
      />

      {summary ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatusTile
            label="ยอดสั่งเดือนนี้"
            value={formatCurrency(summary.orderedThisMonth.value)}
            hint={`${formatNumber(summary.orderedThisMonth.count)} ใบ`}
          />
          <StatusTile
            label="ของที่กำลังมา"
            value={formatCurrency(summary.incoming.value)}
            hint={`${formatNumber(summary.incoming.count)} ใบ ยังรับไม่ครบ`}
          />
          <StatusTile
            label="เลยวันนัดส่ง"
            value={`${formatNumber(summary.overdue.count)} ใบ`}
            hint={summary.overdue.count > 0 ? `ของที่ค้าง ${formatCurrency(summary.overdue.value)}` : 'ไม่มีใบที่เลยนัด'}
            tone={summary.overdue.count > 0 ? 'danger' : 'default'}
          />
          <StatusTile
            label="รออนุมัติ"
            value={`${formatNumber(summary.pending.count)} ใบ`}
            hint={formatCurrency(summary.pending.value)}
            tone={summary.pending.count > 0 ? 'warning' : 'default'}
          />
        </div>
      ) : null}

      {overdueOrders.length > 0 && tab !== 'pending' ? (
        <Card className="flex flex-col divide-y divide-slate-200/70 px-5 py-1">
          {overdueOrders.slice(0, OVERDUE_SHOWN).map((order) => {
            const phone = supplierById.get(order.supplierId)?.phone
            const missing = order.items.filter((item) => item.receivedQuantity < item.orderedQuantity)
            return (
              <div key={order._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-[1_1_18rem]">
                  <p className="font-semibold text-text-primary">
                    {order.code} <span className="text-red-700">เลยนัด {daysBetween(order.expectedOn ?? today(), today())} วัน</span>
                  </p>
                  <p className="text-sm text-text-secondary">
                    {supplierName(order.supplierId)}
                    {phone ? (
                      <>
                        {' '}
                        โทร{' '}
                        <a href={`tel:${phone}`} className="font-medium text-primary hover:underline">
                          {phone}
                        </a>
                      </>
                    ) : null}{' '}
                    · ขาด {missing.slice(0, 2).map((item) => ingredientName(item.ingredientId)).join(', ')}
                    {missing.length > 2 ? ` และอีก ${missing.length - 2} รายการ` : ''}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {canCreate ? (
                    <Button variant="secondary" onClick={() => setRescheduling(order)}>
                      เลื่อนวันนัดส่ง
                    </Button>
                  ) : null}
                  <LinkButton to={`/master-data/suppliers/${order.supplierId}`} variant="secondary">
                    ดูประวัติเจ้านี้
                  </LinkButton>
                </div>
              </div>
            )
          })}
        </Card>
      ) : null}

      <ChipGroup label="แสดงใบสั่งซื้อ" options={TABS} value={tab} onChange={setTab} />

      <div className="grid grid-cols-1 gap-3 sm:max-w-xl sm:grid-cols-2">
        <Select
          label="Supplier"
          placeholder="ทุก Supplier"
          options={(suppliers ?? []).map((s) => ({ value: s._id, label: s.name }))}
          value={supplierFilter}
          onChange={(event) => setParam('supplierId', event.target.value)}
        />
        {tab === 'all' ? (
          <Select
            label="สถานะ"
            placeholder="ทุกสถานะ"
            options={PURCHASE_ORDER_STATUSES.map((status) => ({ value: status, label: PURCHASE_ORDER_STATUS_LABEL[status] }))}
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value as PurchaseOrderStatus | '')}
          />
        ) : null}
      </div>
      <DateRangeFilter value={dateRange} onChange={setDateRange} />

      <DataTable
        columns={columns}
        rows={orders ?? []}
        rowKey={(row) => row._id}
        isLoading={isLoading}
        error={error}
        onRetry={() => void refetch()}
        emptyMessage={tab === 'overdue' ? 'ไม่มีใบที่เลยวันนัดส่ง' : tab === 'all' ? 'ยังไม่มีใบสั่งซื้อ' : 'ไม่มีใบสั่งซื้อในกลุ่มนี้'}
      />

      {rescheduling ? <RescheduleModal order={rescheduling} onClose={() => setRescheduling(null)} /> : null}
    </div>
  )
}

function DueCell({ order }: { order: PurchaseOrder }) {
  if (!order.expectedOn) {
    return <span className="text-text-secondary">ไม่ได้นัดไว้</span>
  }
  const delivered = deliveredOn(order)
  const daysLate = daysBetween(order.expectedOn, delivered ?? today())
  let note: { text: string; className: string } | null = null
  if (delivered) {
    note =
      daysLate > 0
        ? { text: `มาช้า ${daysLate} วัน`, className: 'text-amber-700' }
        : { text: 'มาตามนัด', className: 'text-text-secondary' }
  } else if (isWaiting(order)) {
    note =
      daysLate > 0
        ? { text: `เลยนัด ${daysLate} วัน`, className: 'font-semibold text-red-700' }
        : daysLate === 0
          ? { text: 'วันนี้', className: 'text-amber-700' }
          : null
  }
  return (
    <span className="flex flex-col">
      <span className="font-medium">{formatShortDate(order.expectedOn)}</span>
      {note ? <span className={`text-xs ${note.className}`}>{note.text}</span> : null}
    </span>
  )
}

function ReceivedBar({ percent }: { percent: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className="hidden h-2 w-16 overflow-hidden rounded-full bg-slate-200 sm:block" aria-hidden>
        <span className="block h-2 rounded-full bg-primary" style={{ width: `${percent}%` }} />
      </span>
      <span className="num">{percent}%</span>
    </span>
  )
}
