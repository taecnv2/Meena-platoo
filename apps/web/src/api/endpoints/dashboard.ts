import { axiosClient } from '../axiosClient'
import type { DashboardInsights, DashboardSummary } from '@/types/entities'

export interface DashboardSummaryFilter {
  dateFrom?: string
  dateTo?: string
}

export const dashboardApi = {
  ownerSummary: (filter?: DashboardSummaryFilter) =>
    axiosClient.get<DashboardSummary>('/dashboard/owner', { params: filter }).then((response) => response.data),
  /** What waits for approval; the menu polls this on every page. */
  pending: () =>
    axiosClient.get<DashboardSummary['operations']['pending']>('/dashboard/pending').then((response) => response.data),
  /** Daily trend, stock by zone, low-stock watchlist and latest movements; `days` 7-90 (server clamps). */
  insights: (days: number) =>
    axiosClient.get<DashboardInsights>('/dashboard/insights', { params: { days } }).then((response) => response.data),
}
