import { axiosClient } from '../axiosClient'

export type SalesLineKind = 'RECIPE' | 'INGREDIENT' | 'IGNORE'
export type SalesSource = 'FILE' | 'MANUAL'

/** What a name in the sales means, when the person says so. */
export interface SalesChoice {
  kind: SalesLineKind
  recipeId?: string
  ingredientId?: string
  unitId?: string
  zoneId?: string
}

export interface SalesLineInput {
  name: string
  quantity: number
  /** Baht for the whole line. */
  amount?: number
  choice?: SalesChoice
}

export interface SalesPayload {
  date: string
  source: SalesSource
  fileName?: string
  lines: SalesLineInput[]
}

export interface PlannedSalesLine {
  name: string
  /** null = the system doesn't know this name yet. */
  kind: SalesLineKind | null
  recipeId: string | null
  ingredientId: string | null
  unitId: string | null
  zoneId: string | null
  quantity: number
  amount: number
  cost: number
}

/** Quantities are in the ingredient's base unit. */
export interface SalesDeduction {
  ingredientId: string
  zoneId: string
  unit: string
  /** By the recipes. */
  quantity: number
  available: number
  deduct: number
  shortage: number
  /** COUNTED: a later stock count already took it off. COUNT_PENDING: that count still waits for approval. */
  coverage: 'COUNTED' | 'COUNT_PENDING' | null
}

export interface SalesPreview {
  date: string
  existingId: string | null
  lines: PlannedSalesLine[]
  deductions: SalesDeduction[]
  totalAmount: number
  totalCost: number
  unresolved: number
}

export interface SalesDaySummary {
  _id: string
  date: string
  source: SalesSource
  fileName: string | null
  status: 'ACTIVE' | 'CANCELLED'
  lineCount: number
  totalAmount: number
  totalCost: number
  shortageCount: number
  recordedBy: string
  createdAt: string
  cancelReason: string | null
}

export interface SalesDay {
  _id: string
  date: string
  status: 'ACTIVE' | 'CANCELLED'
  totalAmount: number
  lines: Array<{ name: string; kind: SalesLineKind; quantity: number; amount: number; cost: number }>
  shortages: Array<{ ingredientId: string; zoneId: string; quantity: number; unit: string }>
}

export interface SellableItem {
  name: string
  price: number
  kind: 'RECIPE' | 'INGREDIENT'
}

export const salesApi = {
  list: () => axiosClient.get<SalesDaySummary[]>('/sales').then((response) => response.data),
  get: (id: string) => axiosClient.get<SalesDay>(`/sales/${id}`).then((response) => response.data),
  items: () => axiosClient.get<SellableItem[]>('/sales/items').then((response) => response.data),
  /** Works out the deductions without changing any stock. */
  preview: (payload: SalesPayload) => axiosClient.post<SalesPreview>('/sales/preview', payload).then((response) => response.data),
  create: (payload: SalesPayload) => axiosClient.post<SalesDay>('/sales', payload).then((response) => response.data),
  cancel: (id: string, reason: string) =>
    axiosClient.post<SalesDay>(`/sales/${id}/cancel`, { reason }).then((response) => response.data),
}
