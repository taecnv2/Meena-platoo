import { useState } from 'react'
import { supplierBillsApi } from '@/api/endpoints/supplierBills'
import { Button } from '@/components/Button'
import { Modal } from '@/components/Modal'
import { useSaveAction } from '@/hooks/useSaveAction'
import type { SupplierBill } from '@/types/entities'
import { today } from '@/utils/calendarDate'
import { billErrors, billPayload, type BillForm } from '../billForm'
import { BillFields } from './BillFields'

/** Mount it only while it is open. */
export function EditBillModal({ bill, onClose }: { bill: SupplierBill; onClose: () => void }) {
  const [form, setForm] = useState<BillForm>({
    invoiceNo: bill.invoiceNo ?? '',
    billedOn: bill.billedOn,
    dueOn: bill.dueOn,
    amount: String(bill.amount),
    remark: bill.remark ?? '',
  })
  const [isDirty, setIsDirty] = useState(false)
  const suggestion = { dueOn: bill.dueOn, amount: 0 }
  const errors = billErrors(form, suggestion, today())
  const { run, isSaving } = useSaveAction({
    action: () => supplierBillsApi.update(bill._id, billPayload(form, suggestion)),
    success: 'แก้ไขบิลแล้ว',
    changed: ['billsChanged'],
    onSuccess: onClose,
  })
  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`แก้ไขบิล ${bill.code}`}
      isDirty={isDirty}
      footer={
        <Button isLoading={isSaving} disabled={!isDirty || Object.values(errors).some(Boolean)} onClick={() => void run()}>
          บันทึก
        </Button>
      }
    >
      <BillFields
        form={form}
        suggestion={suggestion}
        errors={errors}
        onChange={(patch) => {
          setForm({ ...form, ...patch })
          setIsDirty(true)
        }}
      />
    </Modal>
  )
}
