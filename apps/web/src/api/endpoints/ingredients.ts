import { axiosClient } from '../axiosClient'
import { createCrudApi } from '../createCrudApi'
import type { Ingredient, IngredientUnitConversion, Status } from '@/types/entities'

export interface CreateIngredientPayload {
  code: string
  name: string
  categoryId: string
  baseUnitId: string
  minimumStock?: number
  maximumStock?: number
  defaultCost?: number
  description?: string
  unitConversions?: IngredientUnitConversion[]
  tags?: string[]
  consignmentOwner?: string | null
  status?: Status
}

export type UpdateIngredientPayload = Partial<Omit<CreateIngredientPayload, 'code'>>

export interface PricingChange {
  ingredientId: string
  defaultCost?: number
  minimumStock?: number
}

export interface ZoneMinimumChange {
  ingredientId: string
  /** Base unit; 0 takes it away. */
  minimumStock: number
}

export const ingredientsApi = {
  ...createCrudApi<Ingredient, CreateIngredientPayload, UpdateIngredientPayload>('ingredients'),
  updatePricing: (items: PricingChange[]) =>
    axiosClient.patch<{ updated: number }>('/ingredients/bulk-pricing', { items }).then((response) => response.data),
  updateZoneMinimums: (zoneId: string, items: ZoneMinimumChange[]) =>
    axiosClient.patch<{ updated: number }>('/ingredients/zone-minimums', { zoneId, items }).then((response) => response.data),
}
