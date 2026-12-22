import { axiosClient } from '../axiosClient'
import type { SupplierPrice } from './procurement'
import type { MovementType, PurchaseOrderStatus, RequisitionStatus, StockStatus } from '@/types/entities'

/** Everything about one ingredient; quantities in its base unit, limited to the user's zones. */
export interface IngredientInsight {
  zones: Array<{ zoneId: string; quantity: number; expiresOn: string | null }>
  quantity: number
  value: number
  isWholeRestaurant: boolean
  status: StockStatus
  daysLeft: number | null
  averageDailyUsage: number
  /** Expected use of each weekday in the whole restaurant, Monday first; null when unknown, absent from an older API. */
  usageByWeekday?: number[] | null
  waste: { count: number; quantity: number; value: number }
  movements: Array<{
    id: string
    createdAt: string
    zoneId: string
    movementType: MovementType
    quantity: number
    unit: string
    reason: string | null
    performedBy: string
    balanceAfter: number
  }>
  /** null without permission to see suppliers. */
  purchases: {
    usualSupplierId: string | null
    days: number
    suppliers: Array<SupplierPrice & { boughtQuantity: number }>
  } | null
  /** null without permission to see recipes. */
  menus: Array<{
    recipeId: string
    name: string
    status: 'ACTIVE' | 'INACTIVE'
    perServing: number | null
    soldQuantity: number
    usedQuantity: number
  }> | null
}

export interface SupplierInsight {
  days: number
  spent: { thisMonth: number; lastMonth: number }
  onTime: { judged: number; onTime: number; percent: number | null }
  shortDeliveries: number
  lastPurchase: { at: string; amount: number; ingredientIds: string[] } | null
  items: Array<{
    ingredientId: string
    quantity: number
    amount: number
    lastCost: number | null
    cheaper: { supplierId: string; lastCost: number } | null
    isCompared: boolean
  }>
  orders: Array<{
    id: string
    code: string
    status: PurchaseOrderStatus
    createdAt: string
    expectedOn: string | null
    deliveredOn: string | null
    result: 'ON_TIME' | 'LATE' | 'OVERDUE' | 'WAITING' | null
    rescheduleCount: number
    isShort: boolean
    amount: number
  }>
  leadTimeDays: { min: number; max: number } | null
}

export interface MoneyInsight {
  days: number
  topUsage: Array<{ ingredientId: string; quantity: number; cost: number }>
  priceIncreases: Array<{
    ingredientId: string
    supplierId: string
    lastCost: number
    changePercent: number
    isOverThreshold: boolean
  }>
  priceAlertPercent: number
  openOrders: {
    count: number
    overdue: { count: number; outstandingValue: number }
    rows: Array<{
      id: string
      code: string
      supplierId: string
      receivedPercent: number
      outstandingValue: number
      expectedOn: string | null
      daysLate: number | null
    }>
  }
  idle: { count: number; value: number; rows: Array<{ ingredientId: string; days: number; value: number }> }
}

export interface HomeInsight {
  today: string
  requisitions: Array<{ id: string; code: string; status: RequisitionStatus; itemCount: number; zoneId: string }>
  expiring: Array<{ lotId: string; ingredientId: string; zoneId: string; quantity: number; daysLeft: number }>
  counts: Array<{
    zoneId: string
    lastCountedOn: string | null
    isRecount: boolean
    /** The count to repeat. */
    countId: string | null
    /** The round that is due; null for a recount. */
    roundId: string | null
    roundName: string | null
    overdueDays: number | null
  }>
  lowStock: Array<{
    ingredientId: string
    zoneId: string
    quantity: number
    warehouseQuantity: number
    /** The zone's own minimum; 0 = not set. */
    minimumStock?: number
    daysLeft: number | null
    suggestedQuantity: number | null
  }>
  /** Unpaid bills; null for whoever doesn't record payments, absent from an older API. */
  bills?: { overdue: { count: number; amount: number }; dueSoon: { count: number; amount: number } } | null
}

export const insightsApi = {
  home: () => axiosClient.get<HomeInsight>('/insights/home').then((response) => response.data),
  money: () => axiosClient.get<MoneyInsight>('/insights/money').then((response) => response.data),
  ingredient: (id: string) => axiosClient.get<IngredientInsight>(`/insights/ingredients/${id}`).then((response) => response.data),
  supplier: (id: string) => axiosClient.get<SupplierInsight>(`/insights/suppliers/${id}`).then((response) => response.data),
}
