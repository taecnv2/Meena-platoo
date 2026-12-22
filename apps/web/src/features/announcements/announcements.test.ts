import { expect, it } from 'vitest'
import { canOpenPath } from '@/constants/nav'
import { ANNOUNCEMENTS } from './announcements'

it('has unique ids that start with the date, newest first', () => {
  const ids = ANNOUNCEMENTS.map((item) => item.id)
  expect(new Set(ids).size).toBe(ids.length)
  for (const { id, date } of ANNOUNCEMENTS) {
    // The API refuses any other shape.
    expect(id).toMatch(/^\d{4}-\d{2}-\d{2}-[a-z0-9-]{1,60}$/)
    expect(id.startsWith(`${date}-`)).toBe(true)
    expect(new Date(date).toISOString().slice(0, 10)).toBe(date)
  }
  const dates = ANNOUNCEMENTS.map((item) => item.date)
  expect(dates).toEqual([...dates].sort().reverse())
})

it('links only to pages that exist, and says what changed', () => {
  const owner = { isSuperScope: true, permissions: [] }
  for (const item of ANNOUNCEMENTS) {
    if (item.action) {
      expect(canOpenPath(owner, item.action.path)).toBe(true)
    }
    if (item.kind === 'changed') {
      expect(item.before.trim() && item.after.trim()).toBeTruthy()
    }
  }
})
