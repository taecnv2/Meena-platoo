import { useMemo } from 'react'
import type { Ingredient } from '@/types/entities'
import { SearchableSelect } from './SearchableSelect'

interface IngredientAdderProps {
  ingredients: Ingredient[] | undefined
  /** Already in the list, so not offered again. */
  excludeIds: string[]
  onAdd: (ingredient: Ingredient) => void
  label?: string
  error?: string
}

/** Type a name, pick it, and it joins the list below; the box empties for the next item. */
export function IngredientAdder({ ingredients, excludeIds, onAdd, label = 'เพิ่มวัตถุดิบ', error }: IngredientAdderProps) {
  const options = useMemo(() => {
    const excluded = new Set(excludeIds)
    return (ingredients ?? [])
      .filter((ingredient) => ingredient.status === 'ACTIVE' && !excluded.has(ingredient._id))
      .map((ingredient) => ({ value: ingredient._id, label: `${ingredient.name} (${ingredient.code})` }))
  }, [ingredients, excludeIds])

  return (
    <SearchableSelect
      id="ingredient-adder"
      label={label}
      placeholder="พิมพ์ชื่อหรือรหัส แล้วเลือกเพื่อเพิ่ม"
      options={options}
      value=""
      error={error}
      onChange={(event) => {
        const picked = (ingredients ?? []).find((ingredient) => ingredient._id === event.target.value)
        if (picked) {
          onAdd(picked)
        }
      }}
    />
  )
}
