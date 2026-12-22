import { axiosClient } from '../axiosClient'
import { downloadFile } from '../downloadFile'
import type {
  ComparisonPeriodType,
  ComparisonReport,
  ConsignmentOwnerReport,
  CostReport,
  LedgerReport,
  SupplierStatement,
  InventoryReportRow,
  PurchaseReport,
  RequisitionReport,
  WasteReport,
  ZoneReportRow,
} from '@/types/entities'

export interface ActivityReportFilter {
  dateFrom?: string
  dateTo?: string
  zoneId?: string
}

export interface PurchaseReportFilter {
  dateFrom?: string
  dateTo?: string
  supplierId?: string
}

export interface LedgerFilter {
  dateFrom: string
  dateTo: string
  zoneId?: string
  categoryId?: string
}

export interface SupplierStatementFilter {
  supplierId: string
  dateFrom?: string
  dateTo?: string
}

export interface ConsignmentFilter {
  dateFrom?: string
  dateTo?: string
  owner?: string
}

export interface MenuProfitRow {
  recipeId: string
  name: string
  status: 'ACTIVE' | 'INACTIVE'
  ingredientCount: number
  /** Per serving at today's price and ingredient costs. */
  sellingPrice: number
  cost: number
  costPercent: number | null
  profit: number
  isOverTarget: boolean
  isCostIncomplete: boolean
  suggestedPrice: number | null
  /** Sold in the period, at the costs of each day. */
  soldQuantity: number
  soldAmount: number
  soldCost: number
  soldProfit: number
}

export interface MenuProfitReport {
  dateFrom: string
  dateTo: string
  targetPercent: number
  salesDays: number
  totals: { amount: number; cost: number; costPercent: number | null; profit: number }
  /** Sold without a recipe, left out of the totals. */
  otherAmount: number
  overTargetCount: number
  rows: MenuProfitRow[]
}

/** Quantities are in the ingredient's base unit. */
export interface UsageVarianceRow {
  ingredientId: string
  zoneId: string
  salesFrom: string
  salesTo: string
  countedAt: string
  isOpeningEstimated: boolean
  opening: number
  received: number
  waste: number
  otherOut: number
  closing: number
  actual: number
  expected: number
  soldQuantity: number
  difference: number
  differencePercent: number
  differenceValue: number
  isOver: boolean
}

export interface UsageVarianceReport {
  dateFrom: string
  dateTo: string
  thresholdPercent: number
  rows: UsageVarianceRow[]
  overValue: number
  overCount: number
  overCountValue: number
  lastCountedAt: string | null
  uncounted: Array<{ ingredientId: string; zoneId: string }>
  incomparable: Array<{ ingredientId: string; zoneId: string }>
  missingSalesDates: string[]
}

export interface CostChange {
  cost: number
  previousCost: number
  /** Share of the total. */
  percent: number | null
  /** null when there was nothing in the previous period. */
  changePercent: number | null
}

export interface CostBreakdownRow extends CostChange {
  id: string
  name: string
}

export type CostGroup = 'USED' | 'STAFF_MEAL' | 'WASTE' | 'SHORTAGE'

export interface CostBreakdown {
  current: { from: string; to: string }
  previous: { from: string; to: string }
  total: CostChange
  groups: Array<{ group: CostGroup } & CostChange>
  byCategory: CostBreakdownRow[]
  byIngredient: CostBreakdownRow[]
  byZone: CostBreakdownRow[]
}

export const reportsApi = {
  costBreakdown: (filter?: ActivityReportFilter) =>
    axiosClient.get<CostBreakdown>('/reports/cost-breakdown', { params: filter }).then((r) => r.data),
  menuProfit: (filter?: { dateFrom?: string; dateTo?: string }) =>
    axiosClient.get<MenuProfitReport>('/reports/menu-profit', { params: filter }).then((r) => r.data),
  usageVariance: (filter?: ActivityReportFilter) =>
    axiosClient.get<UsageVarianceReport>('/reports/usage-variance', { params: filter }).then((r) => r.data),
  ledger: (filter: LedgerFilter) =>
    axiosClient.get<LedgerReport>('/reports/ledger', { params: filter }).then((r) => r.data),
  supplierStatement: (filter: SupplierStatementFilter) =>
    axiosClient.get<SupplierStatement>('/reports/supplier-statement', { params: filter }).then((r) => r.data),
  consignment: (filter?: ConsignmentFilter) =>
    axiosClient.get<ConsignmentOwnerReport[]>('/reports/consignment', { params: filter }).then((r) => r.data),
  zone: (filter?: ActivityReportFilter) =>
    axiosClient.get<ZoneReportRow[]>('/reports/zone', { params: filter }).then((r) => r.data),
  requisition: (filter?: ActivityReportFilter) =>
    axiosClient.get<RequisitionReport>('/reports/requisition', { params: filter }).then((r) => r.data),
  comparison: (periodType: ComparisonPeriodType, dateFrom?: string, dateTo?: string) =>
    axiosClient
      .get<ComparisonReport>('/reports/comparison', { params: { periodType, dateFrom, dateTo } })
      .then((r) => r.data),
  inventory: (filter?: ActivityReportFilter) =>
    axiosClient.get<InventoryReportRow[]>('/reports/inventory', { params: filter }).then((r) => r.data),
  purchase: (filter?: PurchaseReportFilter) =>
    axiosClient.get<PurchaseReport>('/reports/purchase', { params: filter }).then((r) => r.data),
  waste: (filter?: ActivityReportFilter) =>
    axiosClient.get<WasteReport>('/reports/waste', { params: filter }).then((r) => r.data),
  cost: (filter?: ActivityReportFilter) =>
    axiosClient.get<CostReport>('/reports/cost', { params: filter }).then((r) => r.data),
  exportZone: (format: 'csv' | 'pdf', filter?: ActivityReportFilter) =>
    downloadFile('/reports/zone/export', { ...filter, format }),
  exportRequisition: (format: 'csv' | 'pdf', filter?: ActivityReportFilter) =>
    downloadFile('/reports/requisition/export', { ...filter, format }),
  exportComparison: (format: 'csv' | 'pdf', periodType: ComparisonPeriodType, dateFrom?: string, dateTo?: string) =>
    downloadFile('/reports/comparison/export', { periodType, dateFrom, dateTo, format }),
  exportInventory: (format: 'csv' | 'pdf', filter?: ActivityReportFilter) =>
    downloadFile('/reports/inventory/export', { ...filter, format }),
  exportPurchase: (format: 'csv' | 'pdf', filter?: PurchaseReportFilter) =>
    downloadFile('/reports/purchase/export', { ...filter, format }),
  exportWaste: (format: 'csv' | 'pdf', filter?: ActivityReportFilter) =>
    downloadFile('/reports/waste/export', { ...filter, format }),
  exportCost: (format: 'csv' | 'pdf', filter?: ActivityReportFilter) =>
    downloadFile('/reports/cost/export', { ...filter, format }),
}
