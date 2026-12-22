import { useState } from 'react'
import { supplierBillsApi } from '@/api/endpoints/supplierBills'
import { Button } from '@/components/Button'
import { Input } from '@/components/Input'
import { Modal } from '@/components/Modal'
import { useSaveAction } from '@/hooks/useSaveAction'
import type { SupplierBill } from '@/types/entities'
import { today } from '@/utils/calendarDate'
import { formatCurrency } from '@/utils/format'
import { parseAmount } from '../billForm'

/** Mount it only while it is open. */
export function CreditNoteModal({ bill, onClose }: { bill: SupplierBill; onClose: () => void }) {
  const [form, setForm] = useState({ issuedOn: today(), amount: '', creditNoteNo: '', reason: '' })
  const amount = parseAmount(form.amount)
  const isTooMuch = amount !== null && amount > bill.outstanding
  const isDateValid = Boolean(form.issuedOn) && form.issuedOn <= today()
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch })

  const { run, isSaving } = useSaveAction({
    action: () =>
      supplierBillsApi.addCreditNote(bill._id, {
        issuedOn: form.issuedOn,
        amount: amount ?? 0,
        creditNoteNo: form.creditNoteNo.trim() || undefined,
        reason: form.reason.trim(),
      }),
    success: (saved) => `ลดหนี้แล้ว เหลือค้างจ่าย ${formatCurrency(saved.outstanding)}`,
    changed: ['billsChanged'],
    onSuccess: onClose,
  })

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="เพิ่มใบลดหนี้"
      isDirty={Boolean(form.amount || form.creditNoteNo || form.reason)}
      footer={
        <Button isLoading={isSaving} disabled={amount === null || isTooMuch || !isDateValid || !form.reason.trim()} onClick={() => void run()}>
          บันทึกใบลดหนี้
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <p className="text-sm text-text-secondary">หักยอดค้างของบิลนี้เท่านั้น ไม่ตัดสต๊อก ถ้าส่งของคืน ให้จ่ายสินค้าออกหรือบันทึกของเสียด้วย</p>
        <Input
          label="ยอดที่ลด (บาท)"
          inputMode="decimal"
          value={form.amount}
          error={isTooMuch ? `บิลนี้ค้างอยู่ ${formatCurrency(bill.outstanding)}` : undefined}
          onChange={(event) => set({ amount: event.target.value })}
        />
        <Input label="เหตุผล" placeholder="เช่น คืนปลา 2 กก. ของไม่สด" maxLength={300} value={form.reason} onChange={(event) => set({ reason: event.target.value })} />
        <Input label="เลขที่ใบลดหนี้ (ถ้ามี)" maxLength={60} value={form.creditNoteNo} onChange={(event) => set({ creditNoteNo: event.target.value })} />
        <Input
          label="วันที่"
          type="date"
          max={today()}
          value={form.issuedOn}
          error={isDateValid ? undefined : 'เลือกวันนี้หรือก่อนหน้า'}
          onChange={(event) => set({ issuedOn: event.target.value })}
        />
      </div>
    </Modal>
  )
}
