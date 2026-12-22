import { axiosClient } from '../axiosClient'
import { downloadFile } from '../downloadFile'
import type { PurchaseOrder, PurchaseOrderStatus } from '@/types/entities'

export interface CreatePurchaseOrderPayload {
  supplierId: string
  /** orderedQuantity/unitCost are per `unitId` (e.g. per ลัง); defaults to the base unit. */
  items: Array<{ ingredientId: string; orderedQuantity: number; unitCost: number; unitId?: string }>
  remark?: string
  /** 'YYYY-MM-DD' the goods are due. */
  expectedOn?: string
}

export interface ReceivePurchaseOrderPayload {
  /** Both in the line's ordered unit; default to what is outstanding and the ordered price. */
  items: Array<{ ingredientId: string; quantity?: number; unitCost?: number; expiresOn?: string }>
  /** Zone to receive into (must allow receiving). Defaults to the PO's delivery zone (WAREHOUSE). */
  zoneId?: string
  invoiceNo?: string
  /** The supplier won't send the rest: finish the order after this receipt. */
  closeShortage?: boolean
}

export interface PurchaseOrdersFilter {
  status?: PurchaseOrderStatus
  supplierId?: string
  dateFrom?: string
  dateTo?: string
  /** Approved but not fully received; OVERDUE = also past the due date. */
  view?: 'WAITING' | 'OVERDUE'
}

interface OrderTotals {
  count: number
  value: number
}

export interface PurchasingSummary {
  today: string
  orderedThisMonth: OrderTotals
  /** Not delivered yet, valued at the outstanding part. */
  incoming: OrderTotals
  overdue: OrderTotals
  pending: OrderTotals
}

export const purchasingApi = {
  list: (filter?: PurchaseOrdersFilter) =>
    axiosClient.get<PurchaseOrder[]>('/purchasing', { params: filter }).then((r) => r.data),
  summary: () => axiosClient.get<PurchasingSummary>('/purchasing/summary').then((response) => response.data),
  reschedule: (id: string, payload: { expectedOn: string; reason?: string }) =>
    axiosClient.patch<PurchaseOrder>(`/purchasing/${id}/expected-date`, payload).then((response) => response.data),
  get: (id: string) => axiosClient.get<PurchaseOrder>(`/purchasing/${id}`).then((response) => response.data),
  /** The PDF for the supplier; only for an approved order that is not fully received. */
  downloadDocument: (id: string) => downloadFile(`/purchasing/${id}/document`, {}),
  create: (payload: CreatePurchaseOrderPayload) =>
    axiosClient.post<PurchaseOrder>('/purchasing', payload).then((response) => response.data),
  submit: (id: string) =>
    axiosClient.patch<PurchaseOrder>(`/purchasing/${id}/submit`, {}).then((response) => response.data),
  approve: (id: string) =>
    axiosClient.patch<PurchaseOrder>(`/purchasing/${id}/approve`, {}).then((response) => response.data),
  reject: (id: string, rejectionReason: string) =>
    axiosClient.patch<PurchaseOrder>(`/purchasing/${id}/reject`, { rejectionReason }).then((response) => response.data),
  receive: (id: string, payload: ReceivePurchaseOrderPayload) =>
    axiosClient.patch<PurchaseOrder>(`/purchasing/${id}/receive`, payload).then((response) => response.data),
  closeShortage: (id: string) =>
    axiosClient.patch<PurchaseOrder>(`/purchasing/${id}/close-shortage`, {}).then((response) => response.data),
  cancel: (id: string) =>
    axiosClient.patch<PurchaseOrder>(`/purchasing/${id}/cancel`, {}).then((response) => response.data),
}
