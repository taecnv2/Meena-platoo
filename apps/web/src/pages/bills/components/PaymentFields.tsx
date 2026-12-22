import type { PaymentDetails } from '@/api/endpoints/supplierBills'
import { ChipGroup } from '@/components/ChipGroup'
import { Input } from '@/components/Input'
import { PAYMENT_METHOD_LABEL } from '@/constants/labels'
import type { PaymentMethod } from '@/types/entities'
import { today } from '@/utils/calendarDate'
import { isPaymentValid } from '../billForm'

const METHODS = (Object.keys(PAYMENT_METHOD_LABEL) as PaymentMethod[]).map((value) => ({ value, label: PAYMENT_METHOD_LABEL[value] }))

export function PaymentFields({ value, onChange }: { value: PaymentDetails; onChange: (value: PaymentDetails) => void }) {
  return (
    <div className="flex flex-col gap-4">
      <ChipGroup label="จ่ายด้วย" options={METHODS} value={value.method} onChange={(method) => onChange({ ...value, method })} />
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Input
          label="วันที่จ่าย"
          type="date"
          max={today()}
          value={value.paidOn}
          error={isPaymentValid(value) ? undefined : 'เลือกวันนี้หรือก่อนหน้า'}
          onChange={(event) => onChange({ ...value, paidOn: event.target.value })}
        />
        <Input
          label="เลขอ้างอิง (ถ้ามี)"
          placeholder="เลขที่โอน หรือเลขที่เช็ค"
          maxLength={100}
          value={value.reference ?? ''}
          onChange={(event) => onChange({ ...value, reference: event.target.value })}
        />
      </div>
    </div>
  )
}
