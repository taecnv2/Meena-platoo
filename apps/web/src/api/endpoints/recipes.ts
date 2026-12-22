import { axiosClient } from '../axiosClient'
import type { Status } from '@/types/entities'

export interface RecipeLine {
  ingredientId: string
  quantity: number
  unitId: string
  /** Per serving in the ingredient's base unit; null when the unit no longer converts. */
  baseQuantity: number | null
  baseUnit: string | null
  /** Price of one `unitId`. */
  unitCost: number | null
  cost: number
}

export interface Recipe {
  _id: string
  name: string
  sellingPrice: number
  /** Where the ingredients are taken from; null = the kitchen. */
  zoneId: string | null
  status: Status
  lines: RecipeLine[]
  cost: number
  costPercent: number | null
  suggestedPrice: number | null
  isCostIncomplete: boolean
}

export interface RecipeList {
  foodCostTargetPercent: number
  recipes: Recipe[]
}

export interface SaveRecipePayload {
  name: string
  sellingPrice: number
  zoneId: string | null
  status: Status
  lines: Array<Pick<RecipeLine, 'ingredientId' | 'quantity' | 'unitId'>>
}

export const recipesApi = {
  list: () => axiosClient.get<RecipeList>('/recipes').then((response) => response.data),
  create: (payload: SaveRecipePayload) => axiosClient.post<Recipe>('/recipes', payload).then((response) => response.data),
  update: (id: string, payload: SaveRecipePayload) =>
    axiosClient.patch<Recipe>(`/recipes/${id}`, payload).then((response) => response.data),
  setTarget: (foodCostTargetPercent: number) => axiosClient.patch('/recipes/target', { foodCostTargetPercent }).then(() => undefined),
}
