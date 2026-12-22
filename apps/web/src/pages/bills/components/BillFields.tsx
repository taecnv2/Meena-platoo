import { Input } from '@/components/Input'
import { today } from '@/utils/calendarDate'
import { shownAmount, shownDueOn, type billErrors, type BillForm, type BillSuggestion } from '../billForm'

interface BillFieldsProps {
  form: BillForm
  suggestion: BillSuggestion
  /** Empty until the first try to save. */
  errors: Partial<ReturnType<typeof billErrors>>
  dueHint?: string
  onChange: (patch: Partial<BillForm>) => void
}

/** What is printed on the supplier's bill; the same for a new bill and a correction. */
export function BillFields({ form, suggestion, errors, dueHint, onChange }: BillFieldsProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <Input label="เลขที่บิล (ถ้ามี)" value={form.invoiceNo} maxLength={60} onChange={(event) => onChange({ invoiceNo: event.target.value })} />
      <Input
        label="ยอดตามบิล (บาท)"
        inputMode="decimal"
        value={shownAmount(form, suggestion)}
        error={errors.amount}
        onChange={(event) => onChange({ amount: event.target.value })}
      />
      <Input
        label="วันที่ในบิล"
        type="date"
        max={today()}
        value={form.billedOn}
        error={errors.billedOn}
        onChange={(event) => onChange({ billedOn: event.target.value })}
      />
      <Input
        label="ครบกำหนดจ่าย"
        type="date"
        min={form.billedOn}
        value={shownDueOn(form, suggestion)}
        error={errors.dueOn}
        hint={dueHint}
        onChange={(event) => onChange({ dueOn: event.target.value })}
      />
      <div className="sm:col-span-2">
        <Input label="หมายเหตุ (ถ้ามี)" value={form.remark} maxLength={500} onChange={(event) => onChange({ remark: event.target.value })} />
      </div>
    </div>
  )
}
