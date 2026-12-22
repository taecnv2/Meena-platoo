import { describe, expect, it } from 'vitest'
import { busyWeekdays, weekdayIndex } from './weekdayUsage'

describe('weekdayIndex', () => {
  it('starts the week on Monday', () => {
    expect(weekdayIndex('2026-12-21')).toBe(0)
    expect(weekdayIndex('2026-12-27')).toBe(6)
    expect(weekdayIndex('2023-12-31')).toBe(6)
  })
})

describe('busyWeekdays', () => {
  it('names the days well above average', () => {
    expect(busyWeekdays([6, 6, 6, 6, 14, 20, 20])).toBe('ศ. ส. อา.')
  })

  it('says nothing when the days are alike', () => {
    expect(busyWeekdays([10, 10, 11, 10, 11, 10, 10])).toBeNull()
    expect(busyWeekdays([0, 0, 0, 0, 0, 0, 0])).toBeNull()
  })
})
