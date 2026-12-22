import { axiosClient } from '../axiosClient'
import type { PaymentMethod, SupplierBill } from '@/types/entities'

export type BillView = 'OPEN' | 'OVERDUE' | 'PAID' | 'CANCELLED'

export interface BillTotals {
  count: number
  amount: number
}

export interface BillsSummary {
  today: string
  overdue: BillTotals
  /** Due today or within the next 7 days. */
  dueSoon: BillTotals
  open: BillTotals
  paidThisMonth: number
}

/** Goods received that no bill was recorded for. */
export interface UnbilledDelivery {
  supplierId: string
  invoiceNo: string | null
  /** 'YYYY-MM-DD' */
  receivedOn: string
  receiptIds: string[]
  ingredientIds: string[]
  amount: number
}

export interface SupplierBillDetail {
  bill: SupplierBill
  receipts: Array<{
    id: string
    receivedAt: string
    ingredientId: string
    quantity: number
    unit: string
    amount: number
    orderId: string | null
  }>
}

export interface PaymentDetails {
  paidOn: string
  method: PaymentMethod
  reference?: string
}

export interface BillDetailsPayload {
  invoiceNo?: string
  billedOn: string
  dueOn: string
  amount: number
  remark?: string
}

export interface CreateBillPayload extends BillDetailsPayload {
  supplierId: string
  receiptIds: string[]
  /** Already paid in full. */
  paid?: PaymentDetails
}

export interface CreditNotePayload {
  issuedOn: string
  amount: number
  creditNoteNo?: string
  reason: string
}

const PATH = '/supplier-bills'

export const supplierBillsApi = {
  list: (filter: { view?: BillView; supplierId?: string }) =>
    axiosClient.get<SupplierBill[]>(PATH, { params: filter }).then((response) => response.data),
  summary: () => axiosClient.get<BillsSummary>(`${PATH}/summary`).then((response) => response.data),
  /** Without a supplier: only those that give credit. */
  unbilled: (supplierId?: string) =>
    axiosClient.get<UnbilledDelivery[]>(`${PATH}/unbilled`, { params: { supplierId } }).then((response) => response.data),
  get: (id: string) => axiosClient.get<SupplierBillDetail>(`${PATH}/${id}`).then((response) => response.data),
  create: (payload: CreateBillPayload) => axiosClient.post<SupplierBill>(PATH, payload).then((response) => response.data),
  update: (id: string, payload: BillDetailsPayload) =>
    axiosClient.patch<SupplierBill>(`${PATH}/${id}`, payload).then((response) => response.data),
  cancel: (id: string, reason: string) =>
    axiosClient.patch<SupplierBill>(`${PATH}/${id}/cancel`, { reason }).then((response) => response.data),
  pay: (payload: PaymentDetails & { bills: Array<{ billId: string; amount: number }> }) =>
    axiosClient.post<SupplierBill[]>(`${PATH}/payments`, payload).then((response) => response.data),
  cancelPayment: (id: string, paymentId: string, reason: string) =>
    axiosClient.patch<SupplierBill>(`${PATH}/${id}/payments/${paymentId}/cancel`, { reason }).then((response) => response.data),
  addCreditNote: (id: string, payload: CreditNotePayload) =>
    axiosClient.post<SupplierBill>(`${PATH}/${id}/credit-notes`, payload).then((response) => response.data),
  cancelCreditNote: (id: string, creditNoteId: string, reason: string) =>
    axiosClient.patch<SupplierBill>(`${PATH}/${id}/credit-notes/${creditNoteId}/cancel`, { reason }).then((response) => response.data),
}
