import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Plus } from 'lucide-react'
import { wasteApi } from '@/api/endpoints/waste'
import { getErrorMessage } from '@/api/errors'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { CompactTable } from '@/components/CompactTable'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { DateRangeFilter } from '@/components/DateRangeFilter'
import { IngredientLink } from '@/components/DetailLink'
import { Input } from '@/components/Input'
import { LinkButton } from '@/components/LinkButton'
import { Modal } from '@/components/Modal'
import { PageHeader } from '@/components/PageHeader'
import { SectionCard } from '@/components/SectionCard'
import { Select } from '@/components/Select'
import { StatusTile } from '@/components/StatusTile'
import { useToast } from '@/components/Toast'
import { WASTE_REASON_LABEL, WASTE_STATUS_COLOR, WASTE_STATUS_LABEL } from '@/constants/labels'
import { PERMISSIONS } from '@/constants/permissions'
import { useIngredientNames, useZones } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { useUserNames } from '@/hooks/useUserNames'
import { WASTE_STATUSES, type Waste, type WasteStatus } from '@/types/entities'
import { formatShortDateTime } from '@/utils/calendarDate'
import { cn } from '@/utils/cn'
import type { DateRangeValue } from '@/utils/dateRange'
import { formatCurrency, formatNumber } from '@/utils/format'
import { WasteDetail, WastePicture } from './components/WasteDetail'

export function WastePage() {
  const toast = useToast()
  const queryClient = useQueryClient()
  const canCreate = usePermission(PERMISSIONS.WASTE_CREATE)
  const canApprove = usePermission(PERMISSIONS.WASTE_APPROVE)
  const { nameOf, quantityOf } = useIngredientNames()
  const { nameOf: zoneName } = useZones()
  const userNames = useUserNames()

  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [viewing, setViewing] = useState<Waste | null>(null)
  const [statusFilter, setStatusFilter] = useState<WasteStatus | ''>('')
  const [dateRange, setDateRange] = useState<DateRangeValue>({ dateFrom: null, dateTo: null })
  const [approvingId, setApprovingId] = useState<string | null>(null)
  const [rejectingId, setRejectingId] = useState<string | null>(null)
  const [rejectionReason, setRejectionReason] = useState('')
  const [isMutating, setIsMutating] = useState(false)

  const { data: review } = useQuery({ queryKey: ['waste', 'review'], queryFn: wasteApi.review })
  const { data: pending } = useQuery({
    queryKey: ['waste', 'pending'],
    queryFn: () => wasteApi.list({ status: 'PENDING_APPROVAL' }),
  })
  const { data: wasteRecords, isLoading, error: loadError, refetch } = useQuery({
    queryKey: ['waste', statusFilter, dateRange.dateFrom, dateRange.dateTo],
    queryFn: () =>
      wasteApi.list({
        status: statusFilter || undefined,
        dateFrom: dateRange.dateFrom ?? undefined,
        dateTo: dateRange.dateTo ?? undefined,
      }),
  })

  const selected = pending?.find((row) => row._id === selectedId) ?? pending?.[0]
  const valueOf = (row: Waste) => row.quantity * row.unitCost
  // An approval takes stock out, so balances and the overview change with it.
  const invalidate = () =>
    Promise.all(['waste', 'inventory', 'dashboard', 'insights'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })))

  const handleApprove = async () => {
    if (!approvingId) return
    setIsMutating(true)
    try {
      await wasteApi.approve(approvingId)
      toast.show('success', 'อนุมัติรายการของเสียสำเร็จ')
      await invalidate()
      setApprovingId(null)
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsMutating(false)
    }
  }

  const handleReject = async () => {
    if (!rejectingId || !rejectionReason.trim()) return
    setIsMutating(true)
    try {
      await wasteApi.reject(rejectingId, rejectionReason.trim())
      toast.show('success', 'ปฏิเสธรายการของเสียสำเร็จ')
      await invalidate()
      setRejectingId(null)
      setRejectionReason('')
    } catch (error) {
      toast.show('error', getErrorMessage(error))
    } finally {
      setIsMutating(false)
    }
  }

  const columns: Array<DataTableColumn<Waste>> = [
    {
      key: 'code',
      header: 'เลขที่',
      render: (row) => (
        <span className="flex flex-col">
          <span className="num font-medium">{row.code}</span>
          <span className="text-xs text-text-secondary">{formatShortDateTime(row.createdAt)}</span>
        </span>
      ),
    },
    {
      key: 'ingredient',
      header: 'วัตถุดิบ',
      render: (row) => (
        <span className="flex flex-col">
          <IngredientLink id={row.ingredientId}>{nameOf(row.ingredientId)}</IngredientLink>
          <span className="text-xs text-text-secondary">{zoneName(row.zoneId)}</span>
        </span>
      ),
    },
    { key: 'quantity', header: 'จำนวน', className: 'num', render: (row) => quantityOf(row.ingredientId, row.quantity) },
    { key: 'value', header: 'มูลค่า', className: 'num', render: (row) => (row.unitCost > 0 ? formatCurrency(valueOf(row)) : '-') },
    {
      key: 'reason',
      header: 'สาเหตุ',
      render: (row) => (
        <span className="flex flex-col">
          {WASTE_REASON_LABEL[row.reason]}
          {row.remark ? <span className="text-xs text-text-secondary">{row.remark}</span> : null}
        </span>
      ),
    },
    { key: 'by', header: 'แจ้งโดย', render: (row) => userNames.get(row.reportedBy) ?? '-' },
    {
      key: 'status',
      header: 'สถานะ',
      render: (row) => (
        <span className="inline-flex flex-col items-end gap-1 sm:items-start">
          <Badge color={WASTE_STATUS_COLOR[row.status]}>{WASTE_STATUS_LABEL[row.status]}</Badge>
          {row.rejectionReason ? <span className="text-xs text-text-secondary">{row.rejectionReason}</span> : null}
        </span>
      ),
    },
    {
      key: 'photo',
      header: '',
      render: (row) =>
        row.hasPhoto ? (
          <Button size="sm" variant="secondary" onClick={() => setViewing(row)}>
            <Camera className="size-4" /> ดูรูป
          </Button>
        ) : null,
    },
  ]

  const approvingWaste = pending?.find((w) => w._id === approvingId)
  const repeated = review?.mostRepeated

  const detail = selected ? (
    <WasteDetail
      key={selected._id}
      waste={selected}
      review={review?.pending.items.find((item) => item.wasteId === selected._id)}
      canApprove={canApprove}
      onApprove={() => setApprovingId(selected._id)}
      onReject={() => setRejectingId(selected._id)}
    />
  ) : null

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="ของเสีย"
        description="เห็นรูป มูลค่า และคนแจ้ง ก่อนอนุมัติ"
        actions={
          canCreate ? (
            <LinkButton to="/waste/new">
              <Plus className="size-4" /> แจ้งของเสีย
            </LinkButton>
          ) : undefined
        }
      />

      {review ? (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatusTile
            label="รออนุมัติ"
            value={`${formatNumber(review.pending.count)} รายการ`}
            hint={`รวม ${formatCurrency(review.pending.value)}`}
            tone={review.pending.count > 0 ? 'warning' : 'default'}
          />
          <StatusTile
            label="ของเสียเดือนนี้"
            value={formatCurrency(review.thisMonth.value)}
            hint={`เดือนก่อนทั้งเดือน ${formatCurrency(review.lastMonth.value)}`}
          />
          <StatusTile
            label="เทียบกับยอดที่ใช้"
            value={review.percentOfUsage === null ? '-' : `${formatNumber(review.percentOfUsage)}%`}
            hint="ของต้นทุนที่ใช้ไปทั้งหมดเดือนนี้"
          />
          <StatusTile
            label="เสียบ่อยสุด"
            value={repeated ? nameOf(repeated.ingredientId) : '-'}
            hint={repeated ? `${zoneName(repeated.zoneId)} ${formatNumber(repeated.count)} ครั้ง ใน 7 วัน` : 'ไม่มีของที่เสียซ้ำใน 7 วัน'}
          />
        </div>
      ) : null}

      <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="flex flex-col gap-2.5">
            <h2 className="px-1 text-base font-bold text-text-primary">รออนุมัติ</h2>
            {pending && pending.length === 0 ? (
              <p className="glass rounded-2xl px-4 py-6 text-center text-sm text-text-secondary">ไม่มีรายการรออนุมัติ</p>
            ) : null}
            {(pending ?? []).map((row) => (
              <div key={row._id} className="flex flex-col gap-2.5">
                <button
                  type="button"
                  aria-pressed={row._id === selected?._id}
                  onClick={() => setSelectedId(row._id)}
                  className={cn(
                    'glass flex min-h-16 items-center justify-between gap-3 rounded-2xl px-4 py-3 text-left transition-colors hover:bg-white',
                    row._id === selected?._id && 'ring-2 ring-primary',
                  )}
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold text-text-primary">{nameOf(row.ingredientId)}</span>
                    <span className="text-sm text-text-secondary">
                      {quantityOf(row.ingredientId, row.quantity)} · {zoneName(row.zoneId)}
                    </span>
                  </span>
                  <span className="num shrink-0 font-bold text-red-700">{row.unitCost > 0 ? formatCurrency(valueOf(row)) : '-'}</span>
                </button>
                {/* On a phone the details open right under the row that was tapped. */}
                {row._id === selected?._id ? <div className="xl:hidden">{detail}</div> : null}
              </div>
            ))}
          </section>

          {review ? (
            <SectionCard title="ของเสียเดือนนี้แยกตามสาเหตุ" subtitle={`รวม ${formatCurrency(review.thisMonth.value)} เฉพาะที่อนุมัติแล้ว`}>
              <CompactTable
                rows={review.byReason}
                rowKey={(row) => row.reason}
                emptyMessage="ยังไม่มีของเสียที่อนุมัติในเดือนนี้"
                columns={[
                  { key: 'reason', header: 'สาเหตุ', render: (row) => <span className="font-medium">{WASTE_REASON_LABEL[row.reason]}</span> },
                  { key: 'count', header: 'ครั้ง', isNumber: true, render: (row) => formatNumber(row.count) },
                  { key: 'value', header: 'มูลค่า', isNumber: true, render: (row) => <b>{formatCurrency(row.value)}</b> },
                ]}
              />
            </SectionCard>
          ) : null}
        </div>
        <div className="hidden xl:block">{detail}</div>
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="px-1 text-base font-bold text-text-primary">รายการทั้งหมด</h2>
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
          <div className="sm:max-w-xs">
            <Select
              label="สถานะ"
              placeholder="ทุกสถานะ"
              options={WASTE_STATUSES.map((status) => ({ value: status, label: WASTE_STATUS_LABEL[status] }))}
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as WasteStatus | '')}
            />
          </div>
          <DateRangeFilter value={dateRange} onChange={setDateRange} />
        </div>
        <DataTable columns={columns} rows={wasteRecords ?? []} rowKey={(row) => row._id} isLoading={isLoading} error={loadError} onRetry={() => void refetch()} emptyMessage="ยังไม่มีรายการของเสีย" />
      </div>

      <ConfirmDialog
        isOpen={Boolean(approvingId)}
        title="อนุมัติของเสีย"
        message={`อนุมัติรายการของเสีย ${approvingWaste?.code ?? ''}? สต๊อกจะถูกตัดออกทันที`}
        confirmLabel="อนุมัติ"
        isLoading={isMutating}
        onConfirm={() => void handleApprove()}
        onCancel={() => setApprovingId(null)}
      />

      <Modal isOpen={Boolean(viewing)} onClose={() => setViewing(null)} title={viewing ? `${nameOf(viewing.ingredientId)} ${viewing.code}` : ''}>
        {viewing ? <WastePicture waste={viewing} name={nameOf(viewing.ingredientId)} /> : null}
      </Modal>

      <Modal isOpen={Boolean(rejectingId)} onClose={() => setRejectingId(null)} title="ปฏิเสธของเสีย">
        <div className="flex flex-col gap-4">
          <Input label="เหตุผลที่ปฏิเสธ" value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} />
          <Button variant="danger" isLoading={isMutating} disabled={!rejectionReason.trim()} onClick={() => void handleReject()}>
            ยืนยันการปฏิเสธ
          </Button>
        </div>
      </Modal>
    </div>
  )
}
