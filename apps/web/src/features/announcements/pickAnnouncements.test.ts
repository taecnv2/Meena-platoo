import { expect, it } from 'vitest'
import { canOpenPath, findNavItemForPath } from '@/constants/nav'
import type { Announcement } from './announcements'
import { present, unreadFor, visibleTo } from './pickAnnouncements'

const cook = { isSuperScope: false, permissions: ['requisition.create'] }
const owner = { isSuperScope: true, permissions: [] }

function make(id: string, overrides: Partial<Announcement> = {}): Announcement {
  return { id, date: '2026-12-23', kind: 'new', title: id, summary: id, ...overrides } as Announcement
}
const idsOf = (items: Announcement[]) => items.map((item) => item.id)

it('shows an item to holders of any listed permission, to the owner, or to everyone', () => {
  const items = [
    make('a', { permissions: ['requisition.create', 'waste.create'] }),
    make('b', { permissions: ['purchasing.approve'] }),
    make('c'),
  ]
  expect(idsOf(visibleTo(cook, items))).toEqual(['a', 'c'])
  expect(idsOf(visibleTo(owner, items))).toEqual(['a', 'b', 'c'])
})

it('leaves out what was read, and what came out on or before the day the account was made', () => {
  const items = [make('new', { date: '2026-12-24' }), make('read', { date: '2026-12-24' }), make('same-day')]
  // 18:00 UTC on the 22nd is already the 23rd in Bangkok.
  const joined = { readIds: ['read'], accountCreatedAt: '2026-12-22T18:00:00.000Z' }
  expect(idsOf(unreadFor(cook, joined, items))).toEqual(['new'])
})

it('uses a bar for news and a dialog, changes first, when a way of working changed', () => {
  const news = make('news')
  const change = make('change', { kind: 'changed', before: 'เดิม', after: 'ใหม่' })
  expect(present([])).toEqual({ kind: 'none' })
  expect(present([news])).toEqual({ kind: 'bar', items: [news] })
  expect(present([news, change])).toEqual({ kind: 'dialog', items: [change, news] })
})

it('knows which pages a user can open', () => {
  expect(canOpenPath(cook, '/requisitions/new')).toBe(true)
  expect(canOpenPath(cook, '/purchasing/new')).toBe(false)
  expect(canOpenPath(cook, '/whats-new')).toBe(true)
  expect(canOpenPath(cook, '/home')).toBe(true)
  expect(canOpenPath(owner, '/no-such-page')).toBe(false)
  expect(findNavItemForPath('/whats-new')).toEqual({ label: 'มีอะไรใหม่' })
})

it('goes by the permission the page itself asks for, not that of its shortcut', () => {
  const counter = { isSuperScope: false, permissions: ['stockCount.create', 'sales.create', 'waste.create'] }
  expect(canOpenPath(counter, '/stock-counts')).toBe(false)
  expect(canOpenPath(counter, '/sales')).toBe(false)
  expect(canOpenPath(counter, '/waste/new')).toBe(true)
})
