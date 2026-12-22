import { axiosClient } from '../axiosClient'
import { downloadFile } from '../downloadFile'
import type { ExpiryOverview, StockMovement, StockOutReason, StockOverview, ZoneStock } from '@/types/entities'

/** `quantity`/`unitCost` are in `unitId` (default: the ingredient's base unit); the API converts to base. */
export interface StockInPayload {
  ingredientId: string
  zoneId: string
  quantity: number
  unitId?: string
  unitCost?: number
  weight?: number
  /** 'YYYY-MM-DD'; only used for ingredients that track expiry. */
  expiresOn?: string
  supplierId?: string
  invoiceNo?: string
  remark?: string
}

export interface StockOutPayload {
  ingredientId: string
  zoneId: string
  quantity: number
  unitId?: string
  reason?: StockOutReason
  weight?: number
  remark?: string
}

/** Many lines sharing one zone (and bill), saved all together or not at all. */
export interface BulkStockInPayload extends Pick<StockInPayload, 'zoneId' | 'supplierId' | 'invoiceNo'> {
  items: Array<Omit<StockInPayload, 'zoneId' | 'supplierId' | 'invoiceNo'>>
}

export interface BulkStockOutPayload extends Pick<StockOutPayload, 'zoneId' | 'reason'> {
  items: Array<Omit<StockOutPayload, 'zoneId' | 'reason'>>
}

export interface AdjustmentPayload {
  ingredientId: string
  zoneId: string
  quantityDelta: number
  unitId?: string
  reason: string
  remark?: string
}

/** `factor`: 1 current base unit = factor new base units (1 ลัง = 12 ขวด -> 12). */
export interface BaseUnitChangePayload {
  ingredientId: string
  newBaseUnitId: string
  factor?: number
  dryRun?: boolean
}

export interface BaseUnitChangeFields {
  unitConversions: Array<{ unitId: string; factor: number }>
  defaultCost: number
  minimumStock: number
  maximumStock: number
}

export interface BaseUnitChangePlan {
  ingredient: { id: string; code: string; name: string }
  fromUnit: { id: string; code: string; name: string }
  toUnit: { id: string; code: string; name: string }
  suggestedFactor: number | null
  factor: number | null
  zones: Array<{ zoneId: string; zoneName: string; before: number; after: number | null }>
  before: BaseUnitChangeFields
  after: BaseUnitChangeFields | null
  blockers: Array<{ code: string; message: string }>
  applied: boolean
}

export interface StockMovementFilter {
  ingredientId?: string
  zoneId?: string
  movementType?: string
  dateFrom?: string
  dateTo?: string
  /** Newest rows to return: 200 by default, 5,000 at most. */
  limit?: number
}

export interface ZoneUsageRow {
  ingredientId: string
  /** What the zone uses on an average day, base unit. */
  averageDailyUsage: number
  suggestedMinimum: number | null
}

export const inventoryApi = {
  balances: (params?: { zoneId?: string; ingredientId?: string }) =>
    axiosClient.get<ZoneStock[]>('/inventory/balances', { params }).then((response) => response.data),
  overview: () => axiosClient.get<StockOverview>('/inventory/overview').then((response) => response.data),
  zoneUsage: (zoneId: string) =>
    axiosClient.get<ZoneUsageRow[]>('/inventory/zone-usage', { params: { zoneId } }).then((response) => response.data),
  lots: () => axiosClient.get<ExpiryOverview>('/inventory/lots').then((response) => response.data),
  setLotExpiry: (lotId: string, payload: { expiresOn: string; reason: string }) =>
    axiosClient.patch(`/inventory/lots/${lotId}`, payload).then(() => undefined),
  /** Dates stock that has no expiry yet; `quantity` in the base unit. */
  dateStock: (payload: { ingredientId: string; zoneId: string; quantity: number; expiresOn: string }) =>
    axiosClient.post('/inventory/lots', payload).then(() => undefined),
  stockInBulk: (payload: BulkStockInPayload) =>
    axiosClient.post<StockMovement[]>('/inventory/stock-in/bulk', payload).then((response) => response.data),
  stockOutBulk: (payload: BulkStockOutPayload) =>
    axiosClient.post<StockMovement[]>('/inventory/stock-out/bulk', payload).then((response) => response.data),
  adjust: (payload: AdjustmentPayload) =>
    axiosClient.post<StockMovement>('/inventory/adjust', payload).then((response) => response.data),
  exportFile: (format: 'csv' | 'pdf', params?: { zoneId?: string; ingredientId?: string }) =>
    downloadFile('/inventory/balances/export', { ...params, format }),
  changeBaseUnit: (payload: BaseUnitChangePayload) =>
    axiosClient.post<BaseUnitChangePlan>('/inventory/base-unit-change', payload).then((response) => response.data),
}

export const stockMovementsApi = {
  list: (params?: StockMovementFilter) =>
    axiosClient.get<StockMovement[]>('/stock-movements', { params }).then((response) => response.data),
  exportFile: (format: 'csv' | 'pdf', params?: StockMovementFilter) =>
    downloadFile('/stock-movements/export', { ...params, format }),
}
