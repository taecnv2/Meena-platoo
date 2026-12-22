import type { PrepRecipe } from '@/api/endpoints/prepRecipes'
import type { Ingredient, Unit } from '@/types/entities'
import { getUnitOptions, type UnitOption } from '@/utils/units'

/** What was typed over the recipe's own figures, by ingredient. */
export interface PrepDraft {
  batches: string
  used: Record<string, string>
  /** Used although the recipe doesn't list them. */
  extraIds: string[]
  output: string | null
}

export const EMPTY_PREP_DRAFT: PrepDraft = { batches: '1', used: {}, extraIds: [], output: null }

export interface PrepLine {
  ingredientId: string
  name: string
  unit: UnitOption | undefined
  /** As typed, or what the recipe says. */
  quantity: string
  /** What the recipe says for this many batches; null for an extra. */
  standard: number | null
  /** In the zone, in the unit shown; null when the balance is not known. */
  available: number | null
  isShort: boolean
  isInvalid: boolean
  cost: number
}

export interface PrepPlan {
  lines: PrepLine[]
  output: { quantity: string; standard: number; isInvalid: boolean }
  cost: number
  costPerUnit: number | null
  /** Names of ingredients without a price: the cost is understated. */
  missingPrices: string[]
  isValid: boolean
}

const trim = (value: number) => Math.round(value * 10000) / 10000
const isAmount = (text: string) => text.trim() !== '' && Number.isFinite(Number(text)) && Number(text) >= 0

/** The recipe scaled to `batches`, with whatever the cook changed. An amount of 0 means not used. */
export function planPrepBatch(
  recipe: PrepRecipe,
  draft: PrepDraft,
  ingredients: Map<string, Ingredient>,
  units: Unit[],
  /** Base-unit quantity in the zone; undefined while unknown. */
  balances: Map<string, number> | undefined,
): PrepPlan {
  const batches = Number(draft.batches) > 0 ? Number(draft.batches) : 0
  const planned = [
    ...recipe.lines.map((line) => ({ ingredientId: line.ingredientId, unitId: line.unitId, standard: trim(line.quantity * batches) })),
    ...draft.extraIds.map((ingredientId) => ({ ingredientId, unitId: ingredients.get(ingredientId)?.baseUnitId ?? '', standard: null })),
  ]
  const lines = planned.map(({ ingredientId, unitId, standard }): PrepLine => {
    const ingredient = ingredients.get(ingredientId)
    const unit = getUnitOptions(ingredient, units).find((option) => option.unitId === unitId)
    const quantity = draft.used[ingredientId] ?? (standard === null ? '' : String(standard))
    const baseQuantity = (Number(quantity) || 0) * (unit?.factor ?? 0)
    const stock = balances ? (balances.get(ingredientId) ?? 0) : null
    return {
      ingredientId,
      name: ingredient?.name ?? 'วัตถุดิบที่ถูกลบ',
      unit,
      quantity,
      standard,
      available: stock === null || !unit ? null : trim(stock / unit.factor),
      isShort: stock !== null && trim(baseQuantity) > trim(stock),
      isInvalid: !isAmount(quantity) || !unit,
      cost: baseQuantity * (ingredient?.defaultCost ?? 0),
    }
  })
  const used = lines.filter((line) => Number(line.quantity) > 0)
  const cost = lines.reduce((sum, line) => sum + line.cost, 0)
  const standardOutput = trim(recipe.yieldQuantity * batches)
  const outputQuantity = draft.output ?? String(standardOutput)
  const isOutputInvalid = !(Number(outputQuantity) > 0)
  return {
    lines,
    output: { quantity: outputQuantity, standard: standardOutput, isInvalid: isOutputInvalid },
    cost,
    costPerUnit: isOutputInvalid ? null : cost / Number(outputQuantity),
    missingPrices: used.filter((line) => !ingredients.get(line.ingredientId)?.defaultCost).map((line) => line.name),
    isValid: batches > 0 && used.length > 0 && !isOutputInvalid && !lines.some((line) => line.isInvalid || line.isShort),
  }
}
