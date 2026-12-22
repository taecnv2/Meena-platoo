import type { Ingredient, StockStatus } from '@/types/entities'

type WithMinimums = Pick<Ingredient, 'minimumStock' | 'zoneMinimums'>

/** What this zone should keep at least; 0 = no minimum of its own. */
export function zoneMinimumOf(ingredient: WithMinimums | undefined, zoneId: string): number {
  return ingredient?.zoneMinimums?.find((row) => row.zoneId === zoneId)?.quantity ?? 0
}

/** The same rule as the whole restaurant: at the minimum already counts as low. */
export function zoneStatus(quantity: number, minimum: number): StockStatus {
  return quantity <= 0 ? 'OUT_OF_STOCK' : quantity <= minimum ? 'LOW_STOCK' : 'NORMAL'
}

/** All zones' minimums together, with one zone's replaced by what is being typed. */
export function totalZoneMinimum(ingredient: WithMinimums, zoneId: string, typed: number): number {
  const others = (ingredient.zoneMinimums ?? []).filter((row) => row.zoneId !== zoneId)
  return Math.round(others.reduce((sum, row) => sum + row.quantity, typed) * 10000) / 10000
}

/** The restaurant can't keep every zone filled when its own minimum is lower than theirs together. */
export function exceedsRestaurantMinimum(ingredient: WithMinimums, zoneId: string, typed: number): boolean {
  return typed > 0 && ingredient.minimumStock > 0 && totalZoneMinimum(ingredient, zoneId, typed) > ingredient.minimumStock
}
