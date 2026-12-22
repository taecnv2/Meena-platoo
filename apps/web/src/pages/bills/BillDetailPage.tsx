import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router-dom'
import { supplierBillsApi } from '@/api/endpoints/supplierBills'
import { Alert } from '@/components/Alert'
import { Badge } from '@/components/Badge'
import { Button } from '@/components/Button'
import { CompactTable } from '@/components/CompactTable'
import { IngredientLink, SupplierLink } from '@/components/DetailLink'
import { ErrorState } from '@/components/ErrorState'
import { LoadingState } from '@/components/LoadingState'
import { PageHeader } from '@/components/PageHeader'
import { SectionCard } from '@/components/SectionCard'
import { StatusTile } from '@/components/StatusTile'
import { PAYMENT_METHOD_LABEL } from '@/constants/labels'
import { PERMISSIONS } from '@/constants/permissions'
import { useIngredientNames, useSuppliers, useUnits } from '@/hooks/useMasterData'
import { usePermission } from '@/hooks/usePermission'
import { useUserNames } from '@/hooks/useUserNames'
import { formatCalendarDate, formatShortDate, today } from '@/utils/calendarDate'
import { formatCurrency, formatQuantity } from '@/utils/format'
import { dueState, round2 } from './billForm'
import { CancelModal, type Cancellation } from './components/CancelModal'
import { CreditNoteModal } from './components/CreditNoteModal'
import { EditBillModal } from './components/EditBillModal'
import { EntryList } from './components/EntryList'
import { PayBillsModal } from './components/PayBillsModal'

export function BillDetailPage() {
  const { id = '' } = useParams<{ id: string }>()
  const canEdit = usePermission(PERMISSIONS.PURCHASING_CREATE)
  const canPay = usePermission(PERMISSIONS.PURCHASING_APPROVE)
  const [dialog, setDialog] = useState<'pay' | 'credit' | 'edit' | null>(null)
  const [cancellation, setCancellation] = useState<Cancellation | null>(null)
  const { nameOf: supplierName } = useSuppliers()
  const { nameOf } = useIngredientNames()
  const { byCode: unitByCode } = useUnits()
  const userNames = useUserNames()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['supplier-bills', 'detail', id],
    queryFn: () => supplierBillsApi.get(id),
  })

  if (isLoading) {
    return <LoadingState />
  }
  if (!data) {
    return (
      <ErrorState error={error} onRetry={() => void refetch()} itemLabel="บิล" backTo={{ path: '/purchasing/bills', label: 'กลับไปรายการบิล' }} />
    )
  }

  const { bill, receipts } = data
  const state = dueState(bill, today())
  const isOpen = bill.status === 'OPEN'
  const difference = round2(bill.amount - bill.receivedAmount)
  const closeDialog = () => setDialog(null)

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title={`บิล ${bill.invoiceNo ?? bill.code}`}
        badge={<Badge color={state.color}>{state.text}</Badge>}
        description={
          <>
            <SupplierLink id={bill.supplierId}>{supplierName(bill.supplierId)}</SupplierLink> · {bill.code} · บันทึกโดย{' '}
            {userNames.get(bill.createdBy) ?? '-'}
          </>
        }
        actions={
          <>
            {canEdit && isOpen ? (
              <Button variant="secondary" onClick={() => setDialog('edit')}>
                แก้ไข
              </Button>
            ) : null}
            {canPay && isOpen ? (
              <>
                <Button variant="secondary" onClick={() => setDialog('credit')}>
                  เพิ่มใบลดหนี้
                </Button>
                <Button onClick={() => setDialog('pay')}>บันทึกการจ่าย</Button>
              </>
            ) : null}
          </>
        }
      />

      {bill.status === 'CANCELLED' ? <Alert title="บิลนี้ถูกยกเลิก">เหตุผล: {bill.cancelReason}</Alert> : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatusTile label="ค้างจ่าย" value={formatCurrency(bill.status === 'CANCELLED' ? 0 : bill.outstanding)} tone={state.color === 'danger' ? 'danger' : 'default'} />
        <StatusTile label="ยอดบิล" value={formatCurrency(bill.amount)} hint={`วันที่ ${formatCalendarDate(bill.billedOn)}`} />
        <StatusTile label="จ่ายแล้ว" value={formatCurrency(bill.paidAmount)} hint={bill.creditAmount > 0 ? `ลดหนี้ ${formatCurrency(bill.creditAmount)}` : undefined} />
        <StatusTile label="ครบกำหนด" value={formatShortDate(bill.dueOn)} hint={formatCalendarDate(bill.dueOn)} />
      </div>

      {bill.remark ? <p className="px-1 text-sm text-text-secondary">หมายเหตุ: {bill.remark}</p> : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <SectionCard title="การจ่าย">
          <EntryList
            emptyMessage="ยังไม่มีการจ่าย"
            canCancel={canPay && bill.status !== 'CANCELLED'}
            userNames={userNames}
            entries={bill.payments}
            describe={(row) => [`จ่าย ${formatCalendarDate(row.paidOn)}`, `${PAYMENT_METHOD_LABEL[row.method]}${row.reference ? ` ${row.reference}` : ''}`]}
            onCancel={(row) =>
              setCancellation({
                title: 'ยกเลิกรายการจ่าย',
                message: `ยอด ${formatCurrency(row.amount)} จะกลับไปเป็นค้างจ่าย รายการนี้ยังเก็บไว้ดูย้อนหลัง`,
                success: 'ยกเลิกรายการจ่ายแล้ว',
                save: (reason) => supplierBillsApi.cancelPayment(bill._id, row._id, reason),
              })
            }
          />
        </SectionCard>
        <SectionCard title="ใบลดหนี้">
          <EntryList
            emptyMessage="ไม่มีใบลดหนี้"
            canCancel={canPay && bill.status !== 'CANCELLED'}
            userNames={userNames}
            entries={bill.creditNotes}
            describe={(row) => [row.reason, `${formatCalendarDate(row.issuedOn)}${row.creditNoteNo ? ` · เลขที่ ${row.creditNoteNo}` : ''}`]}
            onCancel={(row) =>
              setCancellation({
                title: 'ยกเลิกใบลดหนี้',
                message: `ยอด ${formatCurrency(row.amount)} จะกลับไปเป็นค้างจ่าย รายการนี้ยังเก็บไว้ดูย้อนหลัง`,
                success: 'ยกเลิกใบลดหนี้แล้ว',
                save: (reason) => supplierBillsApi.cancelCreditNote(bill._id, row._id, reason),
              })
            }
          />
        </SectionCard>
      </div>

      <SectionCard
        title="ของที่รับในบิลนี้"
        subtitle={
          receipts.length > 0
            ? `รวม ${formatCurrency(bill.receivedAmount)}${difference === 0 ? ' ตรงกับยอดบิล' : ` ต่างจากยอดบิล ${formatCurrency(Math.abs(difference))}`}`
            : undefined
        }
      >
        <CompactTable
          stackOnPhone
          rows={receipts}
          rowKey={(row) => row.id}
          emptyMessage="บิลนี้ไม่ได้ผูกกับของที่รับ"
          columns={[
            { key: 'name', header: 'วัตถุดิบ', render: (row) => <IngredientLink id={row.ingredientId}>{nameOf(row.ingredientId)}</IngredientLink> },
            { key: 'date', header: 'วันที่รับ', render: (row) => formatShortDate(row.receivedAt) },
            { key: 'quantity', header: 'จำนวน', isNumber: true, render: (row) => formatQuantity(row.quantity, unitByCode.get(row.unit)?.name ?? row.unit) },
            { key: 'amount', header: 'ยอดเงิน', isNumber: true, render: (row) => <b>{formatCurrency(row.amount)}</b> },
            {
              key: 'order',
              header: 'ใบสั่งซื้อ',
              render: (row) =>
                row.orderId ? (
                  <Link to={`/purchasing/${row.orderId}`} className="font-medium text-primary hover:underline">
                    เปิดดู
                  </Link>
                ) : (
                  '-'
                ),
            },
          ]}
        />
      </SectionCard>

      {canEdit && isOpen ? (
        <div>
          <Button
            variant="secondary"
            disabled={bill.paidAmount > 0}
            title={bill.paidAmount > 0 ? 'ต้องยกเลิกรายการจ่ายก่อน' : undefined}
            onClick={() =>
              setCancellation({
                title: `ยกเลิกบิล ${bill.code}`,
                message: 'ของที่รับจะกลับไปรอทำบิลใหม่ สต๊อกไม่เปลี่ยน',
                success: 'ยกเลิกบิลแล้ว',
                save: (reason) => supplierBillsApi.cancel(bill._id, reason),
              })
            }
          >
            ยกเลิกบิลนี้
          </Button>
        </div>
      ) : null}

      {dialog === 'pay' ? <PayBillsModal bills={[bill]} supplierName={supplierName(bill.supplierId)} onClose={closeDialog} /> : null}
      {dialog === 'credit' ? <CreditNoteModal bill={bill} onClose={closeDialog} /> : null}
      {dialog === 'edit' ? <EditBillModal bill={bill} onClose={closeDialog} /> : null}
      {cancellation ? <CancelModal cancellation={cancellation} onClose={() => setCancellation(null)} /> : null}
    </div>
  )
}
