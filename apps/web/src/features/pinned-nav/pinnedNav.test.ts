import { describe, expect, it } from 'vitest'
import { NAV_GROUPS, NAV_STANDALONE, type NavUser } from '@/constants/nav'
import { PERMISSIONS } from '@/constants/permissions'
import { MAX_PINS, bottomBarItems, movePin, openPins, togglePin } from './pinnedNav'

const owner = { isSuperScope: true, permissions: [] }
const cook = { isSuperScope: false, permissions: [PERMISSIONS.INVENTORY_READ, PERMISSIONS.REQUISITION_READ] }
const STOCK = '/inventory/balances'
const REQUISITIONS = '/requisitions'
const barPaths = (paths: string[], user: NavUser = owner) => bottomBarItems(openPins(paths, user), user).map((item) => item.path)

describe('openPins', () => {
  it('keeps the order the person chose', () => {
    expect(openPins(['/waste', '/dashboard', STOCK], owner).map((item) => item.label)).toEqual([
      'รายการของเสีย',
      'ภาพรวม',
      'สต๊อกคงเหลือ',
    ])
  })

  it('leaves out pages the role lost and pages that no longer exist', () => {
    expect(openPins(['/management/users', '/gone', STOCK], cook).map((item) => item.path)).toEqual([STOCK])
  })

  it('is empty while an older API version sends no pins', () => {
    expect(openPins(undefined, owner)).toEqual([])
  })
})

describe('togglePin', () => {
  it('adds at the end and takes out again', () => {
    expect(togglePin(['/waste'], STOCK)).toEqual(['/waste', STOCK])
    expect(togglePin(['/waste', STOCK], '/waste')).toEqual([STOCK])
  })

  it('adds nothing once full, but still takes out', () => {
    const full = Array.from({ length: MAX_PINS }, (_, i) => `/page-${i}`)
    expect(togglePin(full, STOCK)).toEqual(full)
    expect(togglePin(full, '/page-0')).toHaveLength(MAX_PINS - 1)
  })
})

describe('movePin', () => {
  it('swaps with the neighbour', () => {
    expect(movePin(['/a', '/b', '/c'], '/c', -1)).toEqual(['/a', '/c', '/b'])
    expect(movePin(['/a', '/b', '/c'], '/a', 1)).toEqual(['/b', '/a', '/c'])
  })

  it('stays put at either end', () => {
    expect(movePin(['/a', '/b'], '/a', -1)).toEqual(['/a', '/b'])
    expect(movePin(['/a', '/b'], '/b', 1)).toEqual(['/a', '/b'])
  })
})

describe('bottomBarItems', () => {
  it.each([
    ['nothing pinned', [], [STOCK, REQUISITIONS]],
    ['one page', ['/waste'], ['/waste', STOCK]],
    ['only stock', [STOCK], [STOCK, REQUISITIONS]],
    ['only requisitions', [REQUISITIONS], [REQUISITIONS, STOCK]],
    ['three pages', ['/waste', '/sales', STOCK], ['/waste', '/sales']],
  ])('%s', (_name, pins, expected) => {
    expect(barPaths(pins)).toEqual(expected)
  })

  it('fills up only with pages the role can open', () => {
    expect(barPaths([], { isSuperScope: false, permissions: [PERMISSIONS.REQUISITION_READ] })).toEqual([REQUISITIONS])
  })
})

it('every page has a name that fits the phone tab bar', () => {
  // Vowel and tone marks sit above or below a letter and take no width.
  const width = (text: string) => text.replace(/\p{Mn}/gu, '').length
  const tooLong = [NAV_STANDALONE, ...NAV_GROUPS.flatMap((group) => group.items)]
    .map((item) => item.shortLabel ?? item.label)
    .filter((label) => width(label) > 11)
  expect(tooLong).toEqual([])
})
