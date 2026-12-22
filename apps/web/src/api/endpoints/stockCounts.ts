import { axiosClient } from '../axiosClient'
import { downloadFile } from '../downloadFile'
import type { StockCount } from '@/types/entities'

export interface CreateStockCountPayload {
  zoneId: string
  items: Array<{ ingredientId: string; actualQuantity: number }>
  recountOf?: string
  roundId?: string
}

export type CountRoundScope = 'ALL' | 'HIGH_VALUE' | 'CATEGORIES'

/** What to count how often. */
export interface CountRound {
  id: string
  name: string
  everyDays: number
  scope: CountRoundScope
  /** HIGH_VALUE: how many items. */
  topCount: number
  categoryIds: string[]
  /** Empty = every zone. */
  zoneIds: string[]
}

export interface CountScheduleRow {
  zoneId: string
  roundId: string
  roundName: string
  everyDays: number
  lastCountedOn: string | null
  dueOn: string | null
  /** 0 = due today, negative = days left, null = never counted. */
  overdueDays: number | null
  isDue: boolean
}

export type SaveCountRound = Omit<CountRound, 'id'> & { id?: string }

export const stockCountsApi = {
  list: () => axiosClient.get<StockCount[]>('/stock-counts').then((response) => response.data),
  get: (id: string) => axiosClient.get<StockCount>(`/stock-counts/${id}`).then((response) => response.data),
  create: (payload: CreateStockCountPayload) =>
    axiosClient.post<StockCount>('/stock-counts', payload).then((response) => response.data),
  approve: (id: string) => axiosClient.patch<StockCount>(`/stock-counts/${id}/approve`, {}).then((response) => response.data),
  rounds: () =>
    axiosClient.get<{ rounds: CountRound[]; schedule: CountScheduleRow[] }>('/stock-counts/rounds').then((response) => response.data),
  saveRounds: (rounds: SaveCountRound[]) =>
    axiosClient.put<CountRound[]>('/stock-counts/rounds', { rounds }).then((response) => response.data),
  /** Ids to count in a zone; with `recountOf`, only the items that differed last time; with `roundId`, what the round covers. */
  sheet: (zoneId: string, recountOf?: string, roundId?: string) =>
    axiosClient
      .get<{ ingredientIds: string[] }>('/stock-counts/sheet', { params: { zoneId, recountOf, roundId } })
      .then((response) => response.data),
  reject: (id: string, payload: { reason: string; recount?: boolean }) =>
    axiosClient.patch<StockCount>(`/stock-counts/${id}/reject`, payload).then((response) => response.data),
  exportFile: (format: 'csv' | 'pdf') => downloadFile('/stock-counts/export', { format }),
}
