import { useState } from 'react'
import { supplierBillsApi } from '@/api/endpoints/supplierBills'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Modal } from '@/components/Modal'
import { useSaveAction } from '@/hooks/useSaveAction'
import type { SupplierBill } from '@/types/entities'
import { formatCurrency } from '@/utils/format'
import { isPaymentValid, newPayment, parseAmount, round2 } from '../billForm'
import { PaymentFields } from './PaymentFields'

interface PayBillsModalProps {
  /** Open bills of one supplier. */
  bills: SupplierBill[]
  supplierName: string
  onClose: () => void
  onPaid?: () => void
}

/** Records money that was already paid. Mount it only while it is open. */
export function PayBillsModal({ bills, supplierName, onClose, onPaid }: PayBillsModalProps) {
  const [payment, setPayment] = useState(newPayment)
  const [amounts, setAmounts] = useState(() => new Map(bills.map((bill) => [bill._id, String(bill.outstanding)])))
  const rows = bills.map((bill) => {
    const text = amounts.get(bill._id) ?? ''
    const amount = parseAmount(text)
    const error = amount === null ? 'ใส่ยอดที่จ่าย' : amount > bill.outstanding ? `ค้างอยู่ ${formatCurrency(bill.outstanding)}` : undefined
    return { bill, text, amount: amount ?? 0, error }
  })
  const total = round2(rows.reduce((sum, row) => sum + row.amount, 0))
  const isValid = rows.every((row) => !row.error) && isPaymentValid(payment)

  const { run, isSaving } = useSaveAction({
    action: () =>
      supplierBillsApi.pay({
        ...payment,
        reference: payment.reference?.trim() || undefined,
        bills: rows.map((row) => ({ billId: row.bill._id, amount: row.amount })),
      }),
    success: `บันทึกการจ่าย ${formatCurrency(total)} แล้ว`,
    changed: ['billsChanged'],
    onSuccess: () => {
      onPaid?.()
      onClose()
    },
  })

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`บันทึกการจ่าย ${supplierName}`}
      isDirty={Boolean(payment.reference)}
      footer={
        <Button isLoading={isSaving} disabled={!isValid} onClick={() => void run()}>
          บันทึกว่าจ่ายแล้ว {formatCurrency(total)}
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-text-secondary">ระบบจดไว้ว่าจ่ายแล้วเท่านั้น ไม่ได้โอนเงินให้ แก้ยอดได้ถ้าจ่ายบางส่วน</p>
        {rows.map(({ bill, text, error }) => (
          <Input
            key={bill._id}
            label={`${bill.invoiceNo ?? bill.code} ค้าง ${formatCurrency(bill.outstanding)}`}
            inputMode="decimal"
            value={text}
            error={error}
            onChange={(event) => setAmounts(new Map(amounts).set(bill._id, event.target.value))}
          />
        ))}
        <PaymentFields value={payment} onChange={setPayment} />
      </div>
    </Modal>
  )
}
