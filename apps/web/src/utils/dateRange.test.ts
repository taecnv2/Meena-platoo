import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getPresetRange, toDateParams } from './dateRange'

describe('getPresetRange', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2026, 11, 22, 12))
  })
  afterEach(() => vi.useRealTimers())

  it.each([
    ['today', '2026-12-22', '2026-12-22'],
    ['yesterday', '2026-12-21', '2026-12-21'],
    ['thisWeek', '2026-12-21', '2026-12-27'],
    ['lastWeek', '2026-12-14', '2026-12-20'],
    ['thisMonth', '2026-12-01', '2026-12-31'],
    ['lastMonth', '2026-11-01', '2026-11-30'],
  ] as const)('%s', (preset, dateFrom, dateTo) => {
    expect(getPresetRange(preset)).toEqual({ dateFrom, dateTo })
  })
})

it('toDateParams leaves an open end out', () => {
  expect(toDateParams({ dateFrom: '2026-12-01', dateTo: null })).toEqual({ dateFrom: '2026-12-01' })
})
