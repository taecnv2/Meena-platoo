import { axiosClient } from '../axiosClient'
import type { PrepRecipe } from './prepRecipes'
import type { ProductionBatch, ProductionLine } from '@/types/entities'

export interface CreateProductionPayload {
  zoneId: string
  inputIngredientId: string
  /** In `inputUnitId` (default: the raw ingredient's base unit). */
  inputQuantity: number
  inputUnitId?: string
  /** Cost per entered input unit (e.g. 440 บาท/kg); defaults to the raw ingredient's defaultCost. */
  inputUnitCost?: number
  outputs: Array<{
    ingredientId: string
    quantity: number
    unitId?: string
    /** Grams per entered unit; when every output has one the raw cost is split by weight. */
    portionWeight?: number
  }>
  /** Trim/scrap in the input's entered unit (yield tracking only). */
  wasteQuantity?: number
  /** Copy each output's computed cost per unit onto the ingredient's defaultCost. */
  updateDefaultCost?: boolean
  remark?: string
}

export interface ProductionFilter {
  zoneId?: string
  ingredientId?: string
  dateFrom?: string
  dateTo?: string
}

/** An API from before prep recipes (during a release) sends one `input` and no `inputs`. */
type StoredBatch = Omit<ProductionBatch, 'inputs'> & { inputs?: ProductionLine[]; input?: ProductionLine }

const withInputs = (batch: StoredBatch): ProductionBatch => ({
  ...batch,
  inputs: batch.inputs ?? (batch.input ? [batch.input] : []),
})

/** Making a prep recipe: what really went in and came out. */
export interface CreatePrepBatchPayload {
  zoneId: string
  prepRecipeId: string
  /** How many times the recipe was made (0.5 = half). */
  batches: number
  lines: Array<{ ingredientId: string; quantity: number; unitId: string }>
  outputQuantity: number
  outputUnitId: string
  remark?: string
}

export const productionApi = {
  list: (filter?: ProductionFilter) =>
    axiosClient.get<StoredBatch[]>('/production', { params: filter }).then((r) => r.data.map(withInputs)),
  create: (payload: CreateProductionPayload) =>
    axiosClient.post<StoredBatch>('/production', payload).then((r) => withInputs(r.data)),
  /** The prep recipes in use, for whoever makes them. */
  recipes: () => axiosClient.get<PrepRecipe[]>('/production/recipes').then((r) => r.data),
  createPrep: (payload: CreatePrepBatchPayload) =>
    axiosClient.post<StoredBatch>('/production/prep', payload).then((r) => withInputs(r.data)),
}
