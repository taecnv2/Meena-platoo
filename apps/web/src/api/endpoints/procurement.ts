import { axiosClient } from '../axiosClient'
import type { PurchaseOrder } from '@/types/entities'

export interface ReorderRow {
  ingredientId: string
  /** Usable stock in the whole restaurant (expired goods excluded), base unit. */
  onHand: number
  /** Ordered but not delivered yet, base unit. */
  incoming: number
  averageDailyUsage: number
  /** Expected use of each weekday, Monday first; null when unknown, absent from an older API. */
  usageByWeekday?: number[] | null
  /** Expected use over the days the order has to cover, base unit. */
  expectedUsage?: number
  daysLeft: number | null
  isUrgent: boolean
  isCappedByShelfLife: boolean
  unitId: string
  /** 1 order unit = `factor` base units. */
  factor: number
  suggestedQuantity: number
  supplierId: string | null
  /** Latest price of each supplier, per base unit, cheapest first. */
  prices: Array<{ supplierId: string; unitCost: number }>
}

export interface ReorderSuggestions {
  days: number
  usageDays: number
  rows: ReorderRow[]
}

export interface SupplierPrice {
  supplierId: string
  lastCost: number
  lastAt: string
  averageBefore: number | null
  changePercent: number | null
  /** Oldest first. */
  history: Array<{ at: string; unitCost: number }>
}

/** All prices are per base unit. */
export interface PriceComparisonRow {
  ingredientId: string
  averageDailyUsage: number
  supplierId: string | null
  suppliers: SupplierPrice[]
}

export interface ProcurementSettings {
  priceAlertPercent: number
  expiryWarningDays: number
}

export interface PurchasingRules {
  preferredSupplierId?: string | null
  leadTimeDays?: number
  trackExpiry?: boolean
  shelfLifeDays?: number | null
}

export interface ReorderLinePayload {
  supplierId: string
  ingredientId: string
  orderedQuantity: number
  unitId: string
  unitCost: number
}

export const procurementApi = {
  reorder: (days: number) =>
    axiosClient.get<ReorderSuggestions>('/procurement/reorder', { params: { days } }).then((response) => response.data),
  /** One submitted purchase order per supplier. */
  createOrders: (items: ReorderLinePayload[]) =>
    axiosClient.post<PurchaseOrder[]>('/procurement/orders', { items }).then((response) => response.data),
  prices: () => axiosClient.get<PriceComparisonRow[]>('/procurement/prices').then((response) => response.data),
  settings: () => axiosClient.get<ProcurementSettings>('/procurement/settings').then((response) => response.data),
  updateSettings: (payload: Partial<ProcurementSettings> & { items?: Array<PurchasingRules & { ingredientId: string }> }) =>
    axiosClient.patch<{ updated: number }>('/procurement/settings', payload).then((response) => response.data),
}
