import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { suppliersApi } from '@/api/endpoints/suppliers'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { PERMISSIONS } from '@/constants/permissions'
import { formatQuantity } from '@/utils/format'
import { getBaseUnit } from '@/utils/units'
import { usePermission } from './usePermission'

/** Ingredients and units, with the lookups pages need to show ids as names. */
export function useIngredientNames() {
  const { data: ingredients } = useQuery({
    queryKey: ['ingredients'],
    queryFn: ingredientsApi.list,
    enabled: usePermission(PERMISSIONS.INGREDIENTS_READ),
  })
  const { data: units } = useQuery({
    queryKey: ['units'],
    queryFn: unitsApi.list,
    enabled: usePermission(PERMISSIONS.UNITS_READ),
  })
  const byId = useMemo(() => new Map((ingredients ?? []).map((row) => [row._id, row])), [ingredients])
  const unitName = (id: string) => getBaseUnit(byId.get(id), units)?.name ?? ''
  return {
    ingredients,
    units,
    byId,
    nameOf: (id: string) => byId.get(id)?.name ?? '-',
    unitName,
    quantityOf: (id: string, quantity: number) => formatQuantity(quantity, unitName(id)),
  }
}

export function useSuppliers() {
  const { data } = useQuery({
    queryKey: ['suppliers'],
    queryFn: suppliersApi.list,
    enabled: usePermission(PERMISSIONS.SUPPLIERS_READ),
  })
  const byId = useMemo(() => new Map((data ?? []).map((row) => [row._id, row])), [data])
  return { suppliers: data, byId, nameOf: (id: string) => byId.get(id)?.name ?? '-' }
}

export function useZones() {
  const { data } = useQuery({ queryKey: ['zones'], queryFn: zonesApi.list, enabled: usePermission(PERMISSIONS.ZONES_READ) })
  const byId = useMemo(() => new Map((data ?? []).map((row) => [row._id, row])), [data])
  return { zones: data, byId, nameOf: (id: string) => byId.get(id)?.name ?? '-' }
}
