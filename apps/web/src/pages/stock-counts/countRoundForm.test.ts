import { describe, expect, it } from 'vitest'
import { roundErrors, toPayload, toRoundForm, type RoundForm } from './countRoundForm'

const form = (patch: Partial<RoundForm> = {}): RoundForm => ({
  key: 'a',
  name: 'ของแพง',
  everyDays: '2',
  scope: 'HIGH_VALUE',
  topCount: '10',
  categoryIds: [],
  zoneIds: [],
  ...patch,
})

describe('roundErrors', () => {
  it('accepts a complete round', () => {
    expect(roundErrors(form())).toEqual({})
  })
  it('names what is missing', () => {
    expect(Object.keys(roundErrors(form({ name: ' ', everyDays: '0', topCount: '' })))).toEqual(['name', 'everyDays', 'topCount'])
    expect(roundErrors(form({ everyDays: '1.5' })).everyDays).toBeTruthy()
    expect(roundErrors(form({ scope: 'CATEGORIES' })).categoryIds).toBeTruthy()
  })
  it('ignores what the chosen kind does not use', () => {
    expect(roundErrors(form({ scope: 'ALL', topCount: '' }))).toEqual({})
  })
})

describe('toPayload', () => {
  it('sends only what the kind uses, and the id only when it has one', () => {
    expect(toPayload(form({ scope: 'ALL', topCount: '', categoryIds: ['x'], name: ' ทั้งโซน ' }))).toEqual({
      name: 'ทั้งโซน',
      everyDays: 2,
      scope: 'ALL',
      topCount: 1,
      categoryIds: [],
      zoneIds: [],
    })
    const saved = toRoundForm({ id: 'r1', name: 'x', everyDays: 7, scope: 'ALL', topCount: 0, categoryIds: [], zoneIds: ['z'] })
    expect(toPayload(saved)).toMatchObject({ id: 'r1', zoneIds: ['z'] })
  })
})
