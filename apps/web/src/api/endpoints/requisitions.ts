import { axiosClient } from '../axiosClient'
import { downloadFile } from '../downloadFile'
import type { Requisition, RequisitionAvailability, RequisitionStatus, RequisitionTemplate } from '@/types/entities'

export interface CreateRequisitionPayload {
  fromZoneId: string
  toZoneId: string
  /** requestedQuantity is in `unitId` (default base unit); stored converted to the base unit. */
  items: Array<{ ingredientId: string; requestedQuantity: number; unitId?: string }>
}

export interface ApproveRequisitionPayload {
  items?: Array<{ ingredientId: string; approvedQuantity: number }>
}

export interface FulfillRequisitionPayload {
  items: Array<{ ingredientId: string; quantity: number }>
}

export interface RequisitionsFilter {
  status?: RequisitionStatus
  dateFrom?: string
  dateTo?: string
}

export const requisitionsApi = {
  list: (filter?: RequisitionsFilter) =>
    axiosClient.get<Requisition[]>('/requisitions', { params: filter }).then((r) => r.data),
  get: (id: string) => axiosClient.get<Requisition>(`/requisitions/${id}`).then((response) => response.data),
  create: (payload: CreateRequisitionPayload) =>
    axiosClient.post<Requisition>('/requisitions', payload).then((response) => response.data),
  approve: (id: string, payload: ApproveRequisitionPayload) =>
    axiosClient.patch<Requisition>(`/requisitions/${id}/approve`, payload).then((response) => response.data),
  reject: (id: string, rejectionReason: string) =>
    axiosClient.patch<Requisition>(`/requisitions/${id}/reject`, { rejectionReason }).then((response) => response.data),
  fulfill: (id: string, payload: FulfillRequisitionPayload) =>
    axiosClient.patch<Requisition>(`/requisitions/${id}/fulfill`, payload).then((response) => response.data),
  cancel: (id: string) => axiosClient.patch<Requisition>(`/requisitions/${id}/cancel`, {}).then((response) => response.data),
  /** Undo a fulfilled requisition: stock handed over goes back to the source zone, status -> CANCELLED. */
  reverse: (id: string, reason: string) =>
    axiosClient.patch<Requisition>(`/requisitions/${id}/reverse`, { reason }).then((response) => response.data),
  /** What the requesting zone may draw from (ids + base-unit quantities). */
  sourceStock: (zoneId: string) =>
    axiosClient
      .get<Array<{ ingredientId: string; quantity: number }>>('/requisitions/source-stock', { params: { zoneId } })
      .then((response) => response.data),
  availability: (id: string) =>
    axiosClient.get<RequisitionAvailability[]>(`/requisitions/${id}/availability`).then((response) => response.data),
  templates: () => axiosClient.get<RequisitionTemplate[]>('/requisitions/templates').then((response) => response.data),
  /** Saving under a name the zone already uses replaces that set. */
  saveTemplate: (payload: CreateRequisitionPayload & { name: string }) =>
    axiosClient.post<RequisitionTemplate>('/requisitions/templates', payload).then((response) => response.data),
  removeTemplate: (id: string) => axiosClient.delete(`/requisitions/templates/${id}`).then((response) => response.data),
  exportFile: (format: 'csv' | 'pdf', filter?: RequisitionsFilter) =>
    downloadFile('/requisitions/export', { ...filter, format }),
}
