import { axiosClient } from '../axiosClient'
import type { Status } from '@/types/entities'
import type { RecipeLine } from './recipes'

/** How the kitchen makes something it keeps in stock: sauce, chilli paste, broth. */
export interface PrepRecipe {
  _id: string
  /** What it makes. */
  ingredientId: string
  /** What one batch gives. */
  yieldQuantity: number
  yieldUnitId: string
  method: string | null
  status: Status
  /** For one batch. */
  lines: RecipeLine[]
  /** One batch at today's prices. */
  cost: number
  costPerUnit: number
  isCostIncomplete: boolean
}

export interface SavePrepRecipePayload {
  ingredientId: string
  yieldQuantity: number
  yieldUnitId: string
  method: string
  status: Status
  lines: Array<Pick<RecipeLine, 'ingredientId' | 'quantity' | 'unitId'>>
}

export const prepRecipesApi = {
  list: () => axiosClient.get<PrepRecipe[]>('/prep-recipes').then((response) => response.data),
  create: (payload: SavePrepRecipePayload) => axiosClient.post<PrepRecipe>('/prep-recipes', payload).then((response) => response.data),
  update: (id: string, payload: SavePrepRecipePayload) =>
    axiosClient.patch<PrepRecipe>(`/prep-recipes/${id}`, payload).then((response) => response.data),
}
