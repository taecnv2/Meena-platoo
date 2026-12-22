import { describe, expect, it } from 'vitest'
import type { Ingredient, Unit } from '@/types/entities'
import { formatPackBreakdown, getUnitOptions } from './units'

const unit = (id: string, name: string, type: string, conversionFactor = 1, status = 'ACTIVE') =>
  ({ _id: id, code: id.toUpperCase(), name, type, conversionFactor, status }) as unknown as Unit
const units = [
  unit('kg', 'กิโลกรัม', 'WEIGHT'),
  unit('g', 'กรัม', 'WEIGHT', 0.001),
  unit('old', 'ขีด', 'WEIGHT', 0.1, 'INACTIVE'),
  unit('l', 'ลิตร', 'VOLUME'),
  unit('bottle', 'ขวด', 'COUNT'),
  unit('case', 'ลัง', 'COUNT'),
]
const ingredient = (baseUnitId: string, unitConversions: Array<{ unitId: string; factor: number }> = []) =>
  ({ baseUnitId, unitConversions }) as unknown as Ingredient

describe('getUnitOptions', () => {
  it('lists the base unit, packs, then active units on the same scale', () => {
    expect(getUnitOptions(ingredient('kg', [{ unitId: 'case', factor: 10 }]), units).map((o) => [o.unitId, o.factor])).toEqual([
      ['kg', 1],
      ['case', 10],
      ['g', 0.001],
    ])
  })
  it('does not scale count units', () => {
    expect(getUnitOptions(ingredient('bottle'), units).map((o) => o.unitId)).toEqual(['bottle'])
  })
})

describe('formatPackBreakdown', () => {
  const bottled = ingredient('bottle', [{ unitId: 'case', factor: 12 }])
  it('splits a quantity into packs and loose units', () => {
    expect(formatPackBreakdown(27, bottled, units)).toBe('2 ลัง 3 ขวด')
    expect(formatPackBreakdown(24, bottled, units)).toBe('2 ลัง')
  })
  it('is null below one pack', () => {
    expect(formatPackBreakdown(11, bottled, units)).toBeNull()
  })
})
