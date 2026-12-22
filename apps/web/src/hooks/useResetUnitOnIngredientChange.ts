import { useEffect, useRef } from 'react'
import type { Ingredient, Unit } from '@/types/entities'
import { getBaseUnit } from '@/utils/units'

/**
 * Resets a unit field to the ingredient's base unit whenever a different ingredient is picked
 * (or the unit list arrives), so a "ลัง" chosen for one item never leaks onto the next.
 */
export function useResetUnitOnIngredientChange(
  ingredient: Ingredient | undefined,
  units: Unit[] | undefined,
  setUnitId: (unitId: string) => void,
): void {
  const ingredientId = ingredient?._id
  const baseUnitId = getBaseUnit(ingredient, units)?._id ?? ''
  const setUnitIdRef = useRef(setUnitId)
  useEffect(() => {
    setUnitIdRef.current = setUnitId
  })
  useEffect(() => {
    // ingredientId is a dependency on purpose: two items can share a base unit (ขวด) but a
    // pack unit picked for the first must still be cleared when switching to the second.
    setUnitIdRef.current(baseUnitId)
  }, [ingredientId, baseUnitId])
}
