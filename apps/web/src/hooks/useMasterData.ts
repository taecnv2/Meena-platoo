import { useQuery } from '@tanstack/react-query'
import { categoriesApi } from '@/api/endpoints/categories'
import { ingredientsApi } from '@/api/endpoints/ingredients'
import { suppliersApi } from '@/api/endpoints/suppliers'
import { unitsApi } from '@/api/endpoints/units'
import { zonesApi } from '@/api/endpoints/zones'
import { PERMISSIONS, type PermissionCode } from '@/constants/permissions'
import type { Unit } from '@/types/entities'
import { formatQuantity } from '@/utils/format'
import { getBaseUnit } from '@/utils/units'
import { usePermission } from './usePermission'

/** Lists that rarely change are kept this long; saving something refreshes them at once. */
const MASTER_STALE_MS = 5 * 60_000

interface Row {
  _id: string
  name: string
}

interface Lookups<T> {
  byId: Map<string, T>
  /** id -> name */
  names: Map<string, string>
}

const lookupCache = new WeakMap<object, Lookups<Row>>()

/** Built once per downloaded list, however many components ask. */
function lookupsOf<T extends Row>(rows: T[]): Lookups<T> {
  const cached = lookupCache.get(rows) as Lookups<T> | undefined
  if (cached) {
    return cached
  }
  const lookups: Lookups<T> = {
    byId: new Map(rows.map((row) => [row._id, row])),
    names: new Map(rows.map((row) => [row._id, row.name])),
  }
  lookupCache.set(rows, lookups)
  return lookups
}

const NO_ROWS: never[] = []

interface MasterDataOptions {
  /**
   * For pages that edit the list or convert with it (stock counts): load the latest on opening.
   * The kept list shows meanwhile; wait for `isFetching` to end before filling a form from it.
   */
  fresh?: boolean
}

function useMasterList<T extends Row>(key: string, list: () => Promise<T[]>, permission: PermissionCode, options?: MasterDataOptions) {
  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: [key],
    queryFn: list,
    enabled: usePermission(permission),
    staleTime: options?.fresh ? 0 : MASTER_STALE_MS,
  })
  const { byId, names } = lookupsOf<T>(data ?? NO_ROWS)
  return { rows: data, byId, names, nameOf: (id: string) => names.get(id) ?? '-', isLoading, isFetching, error, refetch }
}

export const useIngredients = (options?: MasterDataOptions) =>
  useMasterList('ingredients', ingredientsApi.list, PERMISSIONS.INGREDIENTS_READ, options)

export const useSuppliers = (options?: MasterDataOptions) =>
  useMasterList('suppliers', suppliersApi.list, PERMISSIONS.SUPPLIERS_READ, options)

export const useZones = (options?: MasterDataOptions) => useMasterList('zones', zonesApi.list, PERMISSIONS.ZONES_READ, options)

export const useCategories = (options?: MasterDataOptions) =>
  useMasterList('categories', categoriesApi.list, PERMISSIONS.CATEGORIES_READ, options)

const unitCodeCache = new WeakMap<object, { byCode: Map<string, Unit>; nameByCode: Map<string, string> }>()

export function useUnits(options?: MasterDataOptions) {
  const units = useMasterList('units', unitsApi.list, PERMISSIONS.UNITS_READ, options)
  const rows = units.rows ?? NO_ROWS
  let codes = unitCodeCache.get(rows)
  if (!codes) {
    // Movements and documents store the unit's code, not its id.
    codes = {
      byCode: new Map(rows.map((unit) => [unit.code, unit])),
      nameByCode: new Map(rows.map((unit) => [unit.code, unit.name])),
    }
    unitCodeCache.set(rows, codes)
  }
  return { ...units, ...codes }
}

/** Ingredients with their units, for pages that show ids as names and quantities. */
export function useIngredientNames() {
  const { rows: ingredients, byId, nameOf } = useIngredients()
  const { rows: units } = useUnits()
  const unitName = (id: string) => getBaseUnit(byId.get(id), units)?.name ?? ''
  return {
    ingredients,
    units,
    byId,
    nameOf,
    unitName,
    quantityOf: (id: string, quantity: number) => formatQuantity(quantity, unitName(id)),
  }
}
