import { useQuery } from '@tanstack/react-query'
import { dashboardApi } from '@/api/endpoints/dashboard'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from './usePermission'

/** Items waiting for this user's approval, keyed by the nav path where they are handled. */
export function usePendingCounts(): Record<string, number> {
  const canSeeDashboard = usePermission(PERMISSIONS.DASHBOARD_READ)
  const approves = {
    '/requisitions': usePermission(PERMISSIONS.REQUISITION_APPROVE),
    '/purchasing': usePermission(PERMISSIONS.PURCHASING_APPROVE),
    '/waste': usePermission(PERMISSIONS.WASTE_APPROVE),
    '/stock-counts': usePermission(PERMISSIONS.STOCK_COUNT_APPROVE),
  }
  const { data } = useQuery({
    queryKey: ['dashboard', 'owner'],
    queryFn: () => dashboardApi.ownerSummary(),
    enabled: canSeeDashboard && Object.values(approves).some(Boolean),
    refetchInterval: 60_000,
  })
  const pending = data?.operations.pending
  if (!pending) {
    return {}
  }
  return {
    '/requisitions': approves['/requisitions'] ? pending.requisitions : 0,
    '/purchasing': approves['/purchasing'] ? pending.purchaseOrders : 0,
    '/waste': approves['/waste'] ? pending.waste : 0,
    '/stock-counts': approves['/stock-counts'] ? pending.stockCounts : 0,
  }
}
