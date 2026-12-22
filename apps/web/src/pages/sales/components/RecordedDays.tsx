import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { salesApi, type SalesDaySummary } from '@/api/endpoints/sales'
import { getErrorMessage } from '@/api/errors'
import { Alert } from '@/components/Alert'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { DataTable, type DataTableColumn } from '@/components/DataTable'
import { Input } from '@/components/Input'
import { LoadingState } from '@/components/LoadingState'
import { Modal } from '@/components/Modal'
import { useToast } from '@/components/Toast'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import { useUserNames } from '@/hooks/useUserNames'
import { useUnitNameByCode } from '@/hooks/useUnitNameByCode'
import { formatCalendarDate } from '@/utils/calendarDate'
import { formatCurrency, formatFactor, formatNumber } from '@/utils/format'
import { useIngredients } from '@/hooks/useMasterData'
import { invalidateAfter } from '@/api/invalidation'

function SalesDayModal({ day, onClose }: { day: SalesDaySummary; onClose: () => void }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const canCancel = usePermission(PERMISSIONS.SALES_CANCEL) && day.status === 'ACTIVE'
  const unitName = useUnitNameByCode()
  const [isCancelling, setIsCancelling] = useState(false)
  const [reason, setReason] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const { data, error } = useQuery({ queryKey: ['sales', 'days', day._id], queryFn: () => salesApi.get(day._id) })
  const { rows: ingredients } = useIngredients()

  const cancel = async () => {
    setIsSaving(true)
    try {
      await salesApi.cancel(day._id, reason.trim())
      toast.show('success', `ยกเลิกยอดขาย ${formatCalendarDate(day.date)} และคืนของเข้าสต๊อกแล้ว`)
      onClose()
    } catch (cancelError) {
      toast.show('error', getErrorMessage(cancelError))
    } finally {
      setIsSaving(false)
      await invalidateAfter(queryClient, 'salesChanged', 'stockChanged')
    }
  }

  return (
    <Modal
      isOpen
      onClose={onClose}
      isDirty={reason.trim() !== ''}
      title={`ยอดขาย ${formatCalendarDate(day.date)}`}
      footer={
        isCancelling ? (
          <>
            <Button variant="secondary" onClick={() => setIsCancelling(false)}>
              ไม่ยกเลิก
            </Button>
            <Button variant="danger" disabled={!reason.trim()} isLoading={isSaving} onClick={() => void cancel()}>
              ยกเลิกยอดขายและคืนของ
            </Button>
          </>
        ) : (
          <>
            {canCancel ? (
              <Button variant="secondary" onClick={() => setIsCancelling(true)}>
                ยกเลิกยอดขายวันนี้
              </Button>
            ) : null}
            <Button onClick={onClose}>ปิด</Button>
          </>
        )
      }
    >
      {isCancelling ? (
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-primary">
            ของที่ตัดไปจะกลับเข้าสต๊อก ยกเว้นโซนที่ตรวจนับไปแล้วหลังจากนั้น เพราะยอดนับถูกต้องอยู่แล้ว แล้วบันทึกวันนี้ใหม่ได้
          </p>
          <Input
            id="cancel-reason"
            label="เหตุผล"
            placeholder="เช่น เลือกไฟล์ผิดวัน"
            maxLength={300}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      ) : error ? (
        <Alert tone="danger">
          <p>{getErrorMessage(error)}</p>
        </Alert>
      ) : !data ? (
        <LoadingState />
      ) : (
        <div className="flex flex-col gap-4 text-sm">
          {day.cancelReason ? <Alert title="ยกเลิกแล้ว">{day.cancelReason}</Alert> : null}
          {data.shortages.length > 0 ? (
            <Alert tone="warning" title="ของในระบบไม่พอ ควรนับของจริง">
              <ul>
                {data.shortages.map((row) => (
                  <li key={`${row.ingredientId}|${row.zoneId}`}>
                    {ingredients?.find((item) => item._id === row.ingredientId)?.name ?? '-'} ขาด {formatFactor(row.quantity)}{' '}
                    {unitName(row.unit)}
                  </li>
                ))}
              </ul>
            </Alert>
          ) : null}
          <ul className="flex flex-col divide-y divide-slate-200/70">
            {data.lines.map((line) => (
              <li key={line.name} className="flex items-baseline justify-between gap-3 py-2">
                <span className="text-text-primary">
                  {line.name} <span className="num text-text-secondary">x {formatNumber(line.quantity)}</span>
                </span>
                <span className="num font-semibold">{formatCurrency(line.amount)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Modal>
  )
}

export function RecordedDays() {
  const userNames = useUserNames()
  const [opened, setOpened] = useState<SalesDaySummary | null>(null)
  const { data, isLoading, error, refetch } = useQuery({ queryKey: ['sales', 'days'], queryFn: salesApi.list })

  const columns: Array<DataTableColumn<SalesDaySummary>> = [
    { key: 'date', header: 'ขายวันที่', render: (row) => <span className="font-semibold">{formatCalendarDate(row.date)}</span> },
    { key: 'amount', header: 'ยอดขาย', render: (row) => <span className="num">{formatCurrency(row.totalAmount)}</span> },
    { key: 'cost', header: 'ต้นทุนวัตถุดิบ', render: (row) => <span className="num">{formatCurrency(row.totalCost)}</span> },
    { key: 'lines', header: 'รายการ', render: (row) => formatNumber(row.lineCount) },
    {
      key: 'status',
      header: 'สถานะ',
      render: (row) =>
        row.status === 'CANCELLED' ? (
          <Badge>ยกเลิกแล้ว</Badge>
        ) : row.shortageCount > 0 ? (
          <Badge color="warning">ของขาด {formatNumber(row.shortageCount)} รายการ</Badge>
        ) : (
          <Badge color="success">ตัดสต๊อกแล้ว</Badge>
        ),
    },
    { key: 'by', header: 'ผู้บันทึก', render: (row) => userNames.get(row.recordedBy) ?? '-' },
    {
      key: 'actions',
      header: '',
      render: (row) => (
        <button type="button" className="row-action text-primary" onClick={() => setOpened(row)}>
          ดูรายการ
        </button>
      ),
    },
  ]

  return (
    <section className="flex flex-col gap-3">
      <h2 className="px-1 text-lg font-semibold text-text-primary">วันที่บันทึกแล้ว</h2>
      <DataTable
        columns={columns}
        rows={data ?? []}
        rowKey={(row) => row._id}
        isLoading={isLoading}
        error={error}
        onRetry={() => void refetch()}
        emptyMessage="ยังไม่มียอดขายที่บันทึก"
      />
      {opened ? <SalesDayModal day={opened} onClose={() => setOpened(null)} /> : null}
    </section>
  )
}
