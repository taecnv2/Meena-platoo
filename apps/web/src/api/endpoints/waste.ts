import { axiosClient } from '../axiosClient'
import type { Waste, WasteReason, WasteStatus } from '@/types/entities'

export interface CreateWastePayload {
  zoneId: string
  ingredientId: string
  quantity: number
  unitId?: string
  reason: WasteReason
  /** The dated lot being thrown away. */
  stockLotId?: string
  remark?: string
  /** A picture as a data URL, already shrunk by shrinkPhoto(). */
  photo?: string
}

export interface WasteFilter {
  status?: WasteStatus
  ingredientId?: string
  dateFrom?: string
  dateTo?: string
}

export interface WasteTotals {
  count: number
  value: number
}

/** What an approver needs next to the reports; limited to the user's zones. Quantities in the base unit. */
export interface WasteReview {
  pending: WasteTotals & {
    items: Array<{
      wasteId: string
      zoneQuantity: number
      leftAfter: number
      /** Same item and zone in the 7 days up to this report, itself included. */
      repeats: WasteTotals
    }>
  }
  thisMonth: WasteTotals
  lastMonth: WasteTotals
  percentOfUsage: number | null
  byReason: Array<{ reason: WasteReason } & WasteTotals>
  mostRepeated: ({ ingredientId: string; zoneId: string } & WasteTotals) | null
}

export const wasteApi = {
  review: () => axiosClient.get<WasteReview>('/waste/review').then((response) => response.data),
  photo: (id: string) => axiosClient.get<{ dataUrl: string }>(`/waste/${id}/photo`).then((response) => response.data),
  list: (filter?: WasteFilter) =>
    axiosClient.get<Waste[]>('/waste', { params: filter }).then((r) => r.data),
  get: (id: string) => axiosClient.get<Waste>(`/waste/${id}`).then((response) => response.data),
  create: (payload: CreateWastePayload) =>
    axiosClient.post<Waste>('/waste', payload).then((response) => response.data),
  approve: (id: string) =>
    axiosClient.patch<Waste>(`/waste/${id}/approve`, {}).then((response) => response.data),
  reject: (id: string, rejectionReason: string) =>
    axiosClient.patch<Waste>(`/waste/${id}/reject`, { rejectionReason }).then((response) => response.data),
}
