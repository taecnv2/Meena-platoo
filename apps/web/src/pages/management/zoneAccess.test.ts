import { expect, it } from 'vitest'
import { describeZoneAccess } from './zoneAccess'

const names = new Map([
  ['k', 'ครัว'],
  ['w', 'คลัง'],
])

it('says what the user can really reach', () => {
  expect(describeZoneAccess(['k', 'w'], { allZoneAccess: false }, names)).toEqual({ text: 'ครัว, คลัง', isMissing: false })
  expect(describeZoneAccess([], { allZoneAccess: true }, names)).toEqual({ text: 'ทุกโซน', isMissing: false })
  // The role wins: ticked zones don't narrow it.
  expect(describeZoneAccess(['k'], { allZoneAccess: true }, names).text).toBe('ทุกโซน')
  expect(describeZoneAccess([], { allZoneAccess: false }, names)).toEqual({ text: 'ยังไม่ได้กำหนดโซน', isMissing: true })
})

it('does not guess while the role or the zone names are not loaded', () => {
  expect(describeZoneAccess([], undefined, names)).toEqual({ text: '-', isMissing: false })
  expect(describeZoneAccess(['k'], { allZoneAccess: false }, new Map())).toEqual({ text: '-', isMissing: false })
})
