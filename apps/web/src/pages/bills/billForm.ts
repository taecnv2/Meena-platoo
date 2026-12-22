import type { BillDetailsPayload, PaymentDetails, UnbilledDelivery } from '@/api/endpoints/supplierBills'
import type { SupplierBill } from '@/types/entities'
import { addDays, daysBetween, today as currentDate } from '@/utils/calendarDate'

/** What is typed for a bill. `dueOn` and `amount` stay null until someone overrules the suggestion. */
export interface BillForm {
  invoiceNo: string
  billedOn: string
  dueOn: string | null
  amount: string | null
  remark: string
}

export interface BillSuggestion {
  dueOn: string
  /** Value of the goods chosen. */
  amount: number
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100
}

/** "1,250.50" or "1250.5" to a number; null when it is not an amount above zero with at most 2 decimals. */
export function parseAmount(text: string): number | null {
  const plain = text.replace(/,/g, '').trim()
  return /^\d+(\.\d{1,2})?$/.test(plain) && Number(plain) > 0 ? Number(plain) : null
}

export function suggestBill(billedOn: string, creditDays: number | null | undefined, chosen: UnbilledDelivery[]): BillSuggestion {
  return {
    dueOn: billedOn ? addDays(billedOn, creditDays ?? 0) : '',
    amount: round2(chosen.reduce((sum, row) => sum + row.amount, 0)),
  }
}

export const shownAmount = (form: BillForm, suggestion: BillSuggestion): string =>
  form.amount ?? (suggestion.amount > 0 ? String(suggestion.amount) : '')

export const shownDueOn = (form: BillForm, suggestion: BillSuggestion): string => form.dueOn ?? suggestion.dueOn

export function billErrors(form: BillForm, suggestion: BillSuggestion, today: string) {
  const dueOn = shownDueOn(form, suggestion)
  const amount = shownAmount(form, suggestion)
  return {
    billedOn: !form.billedOn ? 'เลือกวันที่ในบิล' : form.billedOn > today ? 'วันที่ในบิลต้องไม่เกินวันนี้' : undefined,
    dueOn: !dueOn ? 'เลือกวันครบกำหนด' : dueOn < form.billedOn ? 'ต้องไม่ก่อนวันที่ในบิล' : undefined,
    amount: parseAmount(amount) === null ? 'ใส่ยอดเงินตามบิล' : undefined,
  }
}

export function billPayload(form: BillForm, suggestion: BillSuggestion): BillDetailsPayload {
  return {
    invoiceNo: form.invoiceNo.trim() || undefined,
    billedOn: form.billedOn,
    dueOn: shownDueOn(form, suggestion),
    amount: parseAmount(shownAmount(form, suggestion)) ?? 0,
    remark: form.remark.trim() || undefined,
  }
}

export const newPayment = (): PaymentDetails => ({ paidOn: currentDate(), method: 'TRANSFER' })

export const isPaymentValid = (payment: PaymentDetails): boolean => Boolean(payment.paidOn) && payment.paidOn <= currentDate()

/** How urgent a bill is, for its badge. */
export function dueState(bill: Pick<SupplierBill, 'status' | 'dueOn'>, today: string): { color: 'success' | 'danger' | 'warning' | 'gray'; text: string } {
  if (bill.status === 'PAID') {
    return { color: 'success', text: 'จ่ายครบแล้ว' }
  }
  if (bill.status === 'CANCELLED') {
    return { color: 'gray', text: 'ยกเลิก' }
  }
  const daysLeft = daysBetween(today, bill.dueOn)
  if (daysLeft < 0) {
    return { color: 'danger', text: `เลยกำหนด ${-daysLeft} วัน` }
  }
  if (daysLeft === 0) {
    return { color: 'warning', text: 'ครบกำหนดวันนี้' }
  }
  return { color: daysLeft <= 7 ? 'warning' : 'gray', text: `อีก ${daysLeft} วัน` }
}
