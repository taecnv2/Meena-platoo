import { describe, expect, it } from 'vitest'
import { exceedsRestaurantMinimum, totalZoneMinimum, zoneMinimumOf, zoneStatus } from './zoneMinimum'

const fish = {
  minimumStock: 10,
  zoneMinimums: [
    { zoneId: 'kitchen', quantity: 4 },
    { zoneId: 'front', quantity: 3 },
  ],
}

describe('zone minimums', () => {
  it('finds the minimum of a zone', () => {
    expect(zoneMinimumOf(fish, 'kitchen')).toBe(4)
    expect(zoneMinimumOf(fish, 'cold')).toBe(0)
    expect(zoneMinimumOf({ minimumStock: 5 }, 'kitchen')).toBe(0)
    expect(zoneMinimumOf(undefined, 'kitchen')).toBe(0)
  })

  it('judges a zone like the restaurant: at the minimum is low', () => {
    expect(zoneStatus(0, 4)).toBe('OUT_OF_STOCK')
    expect(zoneStatus(4, 4)).toBe('LOW_STOCK')
    expect(zoneStatus(5, 4)).toBe('NORMAL')
  })

  it('compares all zones together with the restaurant, using the typed number', () => {
    expect(totalZoneMinimum(fish, 'kitchen', 6)).toBe(9)
    expect(exceedsRestaurantMinimum(fish, 'kitchen', 7)).toBe(false)
    expect(exceedsRestaurantMinimum(fish, 'kitchen', 8)).toBe(true)
    expect(exceedsRestaurantMinimum({ ...fish, minimumStock: 0 }, 'kitchen', 8)).toBe(false)
  })
})
