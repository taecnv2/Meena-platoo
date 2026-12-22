import { describe, expect, it } from 'vitest'
import type { PrepRecipe } from '@/api/endpoints/prepRecipes'
import type { Ingredient, Unit } from '@/types/entities'
import { EMPTY_PREP_DRAFT, planPrepBatch } from './prepBatch'

const units = [
  { _id: 'kg', code: 'KG', name: 'กก.', type: 'WEIGHT', conversionFactor: 1, status: 'ACTIVE' },
  { _id: 'g', code: 'G', name: 'กรัม', type: 'WEIGHT', conversionFactor: 0.001, status: 'ACTIVE' },
] as unknown as Unit[]
const ingredient = (id: string, name: string, defaultCost: number) =>
  [id, { _id: id, name, baseUnitId: 'kg', unitConversions: [], defaultCost, status: 'ACTIVE' } as unknown as Ingredient] as const
const ingredients = new Map([ingredient('chilli', 'พริก', 100), ingredient('sugar', 'น้ำตาล', 40), ingredient('salt', 'เกลือ', 0), ingredient('sauce', 'น้ำจิ้ม', 0)])
const recipe = {
  _id: 'r',
  ingredientId: 'sauce',
  yieldQuantity: 2,
  yieldUnitId: 'kg',
  lines: [
    { ingredientId: 'chilli', quantity: 1, unitId: 'kg' },
    { ingredientId: 'sugar', quantity: 500, unitId: 'g' },
  ],
} as unknown as PrepRecipe
const plenty = new Map([
  ['chilli', 10],
  ['sugar', 10],
])
const plan = (draft = {}, balances: Map<string, number> | undefined = plenty) =>
  planPrepBatch(recipe, { ...EMPTY_PREP_DRAFT, ...draft }, ingredients, units, balances)

describe('planPrepBatch', () => {
  it('scales the recipe, its yield and its cost', () => {
    const result = plan({ batches: '1.5' })
    expect(result.lines.map((line) => line.quantity)).toEqual(['1.5', '750'])
    expect(result.output.quantity).toBe('3')
    expect(result.cost).toBeCloseTo(180)
    expect(result.costPerUnit).toBeCloseTo(60)
    expect(result.isValid).toBe(true)
  })

  it('keeps what was typed next to what the recipe says', () => {
    const result = plan({ batches: '2', used: { chilli: '2.2' }, output: '3.8' })
    expect(result.lines[0]).toMatchObject({ quantity: '2.2', standard: 2 })
    expect(result.output).toMatchObject({ quantity: '3.8', standard: 4 })
  })

  it('compares stock in the unit shown', () => {
    const result = plan({}, new Map([['chilli', 1], ['sugar', 0.4]]))
    expect(result.lines[0]).toMatchObject({ available: 1, isShort: false })
    expect(result.lines[1]).toMatchObject({ available: 400, isShort: true })
    expect(result.isValid).toBe(false)
  })

  it('does not call anything short while the balance is unknown', () => {
    expect(planPrepBatch(recipe, EMPTY_PREP_DRAFT, ingredients, units, undefined).isValid).toBe(true)
  })

  it('lets a line be left out with 0, but not every line or an empty box', () => {
    expect(plan({ used: { sugar: '0' } }).isValid).toBe(true)
    expect(plan({ used: { sugar: '0', chilli: '0' } }).isValid).toBe(false)
    expect(plan({ used: { sugar: '' } }).isValid).toBe(false)
    expect(plan({ batches: '0' }).isValid).toBe(false)
  })

  it('adds extras in their base unit and names the ones without a price', () => {
    const result = plan({ extraIds: ['salt'], used: { salt: '1' } }, new Map([...plenty, ['salt', 5]]))
    expect(result.lines[2]).toMatchObject({ standard: null, quantity: '1' })
    expect(result.missingPrices).toEqual(['เกลือ'])
  })
})
