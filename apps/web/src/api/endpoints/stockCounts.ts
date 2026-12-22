import { axiosClient } from '../axiosClient'
import { downloadFile } from '../downloadFile'
import type { StockCount } from '@/types/entities'

export interface CreateStockCountPayload {
  zoneId: string
  items: Array<{ ingredientId: string; actualQuantity: number }>
  recountOf?: string
}

export const stockCountsApi = {
  list: () => axiosClient.get<StockCount[]>('/stock-counts').then((response) => response.data),
  get: (id: string) => axiosClient.get<StockCount>(`/stock-counts/${id}`).then((response) => response.data),
  create: (payload: CreateStockCountPayload) =>
    axiosClient.post<StockCount>('/stock-counts', payload).then((response) => response.data),
  approve: (id: string) => axiosClient.patch<StockCount>(`/stock-counts/${id}/approve`, {}).then((response) => response.data),
  /** Ids to count in a zone; with `recountOf`, only the items that differed last time. */
  sheet: (zoneId: string, recountOf?: string) =>
    axiosClient
      .get<{ ingredientIds: string[] }>('/stock-counts/sheet', { params: { zoneId, recountOf } })
      .then((response) => response.data),
  reject: (id: string, payload: { reason: string; recount?: boolean }) =>
    axiosClient.patch<StockCount>(`/stock-counts/${id}/reject`, payload).then((response) => response.data),
  exportFile: (format: 'csv' | 'pdf') => downloadFile('/stock-counts/export', { format }),
}
