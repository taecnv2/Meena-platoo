import type { Ingredient, Unit } from '@/types/entities'
import { getUnitOptions, type UnitOption } from '@/utils/units'

export interface DraftLine {
  ingredientId: string
  quantity: string
  unitId: string
}

export interface CostedDraftLine extends DraftLine {
  name: string
  unitOptions: UnitOption[]
  unitName: string
  unitCost: number | null
  cost: number
  isInvalid: boolean
}

/** Mirrors the API's recipe-cost.util.ts so the numbers move while typing. */
export function costDraftLines(lines: DraftLine[], ingredientMap: Map<string, Ingredient>, units: Unit[]): CostedDraftLine[] {
  return lines.map((line) => {
    const ingredient = ingredientMap.get(line.ingredientId)
    const unitOptions = getUnitOptions(ingredient, units)
    const option = unitOptions.find((row) => row.unitId === line.unitId)
    const unitCost = option && ingredient ? option.factor * ingredient.defaultCost : null
    return {
      ...line,
      name: ingredient?.name ?? 'วัตถุดิบที่ถูกลบ',
      unitOptions,
      unitName: option?.name ?? '',
      unitCost,
      cost: (unitCost ?? 0) * (Number(line.quantity) || 0),
      isInvalid: !(Number(line.quantity) > 0) || !option,
    }
  })
}
