import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { inventoryApi } from '@/api/endpoints/inventory'
import { PERMISSIONS } from '@/constants/permissions'
import { usePermission } from '@/hooks/usePermission'
import type { ExpiryLot } from '@/types/entities'

/** What can leave one zone now: on hand minus expired goods, in the base unit. */
export function useUsableStock(zoneId: string) {
  const canRead = usePermission(PERMISSIONS.INVENTORY_READ)
  const { data: balances } = useQuery({
    queryKey: ['inventory', 'balances', zoneId],
    queryFn: () => inventoryApi.balances({ zoneId }),
    enabled: Boolean(zoneId) && canRead,
  })
  const { data: expiry } = useQuery({ queryKey: ['inventory', 'lots'], queryFn: inventoryApi.lots, enabled: canRead })

  /** Dated stock in this zone, soonest expiry first. */
  const lotsById = useMemo(() => {
    const byId = new Map<string, ExpiryLot[]>()
    for (const lot of expiry?.lots ?? []) {
      if (lot.zoneId === zoneId) {
        byId.set(lot.ingredientId, [...(byId.get(lot.ingredientId) ?? []), lot])
      }
    }
    return byId
  }, [expiry, zoneId])
  const stockById = useMemo(
    () =>
      new Map(
        (balances ?? []).map((row) => {
          const expired = (lotsById.get(row.ingredientId) ?? [])
            .filter((lot) => lot.status === 'EXPIRED')
            .reduce((sum, lot) => sum + lot.quantity, 0)
          return [row.ingredientId, Math.max(0, Math.round((row.quantity - expired) * 10000) / 10000)]
        }),
      ),
    [balances, lotsById],
  )
  return { isLoaded: balances !== undefined, lotsById, stockById }
}
