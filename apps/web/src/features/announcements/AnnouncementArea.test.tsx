// @vitest-environment jsdom
import { QueryClient, QueryClientProvider, onlineManager } from '@tanstack/react-query'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import AnnouncementArea from './AnnouncementArea'
import type { Announcement } from './announcements'

const mocks = vi.hoisted(() => ({
  state: vi.fn(),
  markRead: vi.fn(),
  hasNewVersion: false,
  user: { id: 'u1', isSuperScope: false, permissions: ['requisition.create'] },
  items: [] as Announcement[],
}))
vi.mock('@/api/endpoints/announcements', () => ({
  announcementsApi: { state: mocks.state, markRead: mocks.markRead },
}))
vi.mock('@/features/auth/AuthContext', () => ({ useAuth: () => ({ user: mocks.user }) }))
vi.mock('./useNewVersion', () => ({ useNewVersion: () => mocks.hasNewVersion }))
vi.mock('./announcements', () => ({
  get ANNOUNCEMENTS() {
    return mocks.items
  },
}))

const repeat: Announcement = {
  id: '2026-12-23-repeat',
  date: '2026-12-23',
  kind: 'new',
  title: 'เบิกซ้ำได้',
  summary: 'ไม่ต้องพิมพ์ซ้ำ',
  action: { label: 'ลองใช้เลย', path: '/requisitions/new' },
}
const photo: Announcement = { id: '2026-12-23-photo', date: '2026-12-23', kind: 'new', title: 'แนบรูปได้', summary: 'ถ่ายจากมือถือ' }
const count: Announcement = {
  id: '2026-12-23-count',
  date: '2026-12-23',
  kind: 'changed',
  title: 'นับแบบไม่เห็นยอด',
  summary: 'ใส่จำนวนที่นับได้',
  before: 'เห็นยอดในระบบ',
  after: 'นับของจริง',
}

function Where() {
  return <span data-testid="path">{useLocation().pathname}</span>
}

let client: QueryClient
function draw(items: Announcement[]) {
  mocks.items = items
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/home']}>
        <Where />
        <main data-testid="area">
          <AnnouncementArea />
        </main>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }))
const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)))
const expectNothingShown = () => {
  expect(screen.getByTestId('area').childElementCount).toBe(0)
  expect(screen.queryByRole('dialog')).toBeNull()
}

beforeEach(() => {
  client = new QueryClient()
  mocks.hasNewVersion = false
  mocks.user.permissions = ['requisition.create']
  mocks.state.mockReset().mockResolvedValue({ readIds: [], accountCreatedAt: '2026-12-01T00:00:00.000Z' })
  mocks.markRead.mockReset().mockResolvedValue(undefined)
})
afterEach(cleanup)

it('one news item: the bar opens the details, รับทราบ marks it read', async () => {
  draw([repeat])
  expect(await screen.findByText('เบิกซ้ำได้')).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
  press('ดู')
  expect(screen.getByRole('dialog').textContent).toContain('ไม่ต้องพิมพ์ซ้ำ')
  press('รับทราบ')
  expect(mocks.markRead.mock.calls).toEqual([[[repeat.id]]])
  await waitFor(expectNothingShown)
})

it('one news item: the action opens the page and marks it read', async () => {
  draw([repeat])
  fireEvent.click(await screen.findByRole('button', { name: 'ดู' }))
  press('ลองใช้เลย')
  expect(screen.getByTestId('path').textContent).toBe('/requisitions/new')
  expect(mocks.markRead.mock.calls).toEqual([[[repeat.id]]])
  await waitFor(expectNothingShown)
})

it('several news items: ✕ marks all of them', async () => {
  draw([repeat, photo])
  expect(await screen.findByText('มีอะไรใหม่ 2 เรื่อง')).toBeTruthy()
  press('ปิดประกาศ')
  expect(mocks.markRead.mock.calls).toEqual([[[repeat.id, photo.id]]])
  await waitFor(expectNothingShown)
})

it('a change opens by itself and has no ✕', async () => {
  draw([count])
  const dialog = await screen.findByRole('dialog')
  expect(dialog.textContent).toContain('เดิมเห็นยอดในระบบ')
  expect(dialog.textContent).toMatch(/ตั้งแต่.*นับของจริง/)
  expect(screen.queryByRole('button', { name: 'ปิด' })).toBeNull()
  press('รับทราบ')
  expect(mocks.markRead.mock.calls).toEqual([[[count.id]]])
  await waitFor(expectNothingShown)
})

it('a change among other news: one dialog with the change first, รับทราบทั้งหมด marks all', async () => {
  draw([repeat, count])
  const text = (await screen.findByRole('dialog')).textContent ?? ''
  expect(text.indexOf(count.title)).toBeGreaterThan(-1)
  expect(text.indexOf(count.title)).toBeLessThan(text.indexOf(repeat.title))
  expect(text).toContain('นับของจริง')
  press('รับทราบทั้งหมด')
  expect(mocks.markRead.mock.calls).toEqual([[[count.id, repeat.id]]])
})

it('opening one item from the list marks only it, and nothing brings the dialog back before the next load', async () => {
  const { unmount } = draw([count, repeat])
  await screen.findByRole('dialog')
  fireEvent.click(screen.getByRole('button', { name: /เบิกซ้ำได้/ }))
  expect(mocks.markRead.mock.calls).toEqual([[[repeat.id]]])
  expect(screen.getByTestId('path').textContent).toBe('/requisitions/new')
  await waitFor(expectNothingShown)

  // The ingredient page refreshes every query after a save.
  await act(() => client.invalidateQueries())
  expect(mocks.state).toHaveBeenCalledTimes(2)
  expectNothingShown()

  // The layout may be mounted again on another page.
  unmount()
  draw([count, repeat])
  await settle()
  expectNothingShown()

  // A real reload starts with an empty cache: what is left comes back.
  cleanup()
  client = new QueryClient()
  mocks.state.mockResolvedValue({ readIds: [repeat.id], accountCreatedAt: '2026-12-01T00:00:00.000Z' })
  draw([count, repeat])
  expect((await screen.findByRole('dialog')).textContent).toContain(count.title)
})

it('an older API (404) shows nothing', async () => {
  mocks.state.mockRejectedValue(new Error('404'))
  draw([repeat, count])
  await waitFor(() => expect(mocks.state).toHaveBeenCalledTimes(1))
  await settle()
  expectNothingShown()
})

it('a failed save still hides the item, also after a refresh', async () => {
  mocks.markRead.mockRejectedValue(new Error('offline'))
  draw([repeat])
  await screen.findByText('เบิกซ้ำได้')
  press('ปิดประกาศ')
  await waitFor(expectNothingShown)
  await act(() => client.invalidateQueries())
  expectNothingShown()
})

it('hides the action the user may not open', async () => {
  mocks.user.permissions = []
  draw([repeat])
  fireEvent.click(await screen.findByRole('button', { name: 'ดู' }))
  expect(screen.queryByRole('button', { name: 'ลองใช้เลย' })).toBeNull()
  expect(screen.getByRole('button', { name: 'รับทราบ' })).toBeTruthy()
})

it('a new version replaces the announcement bar', async () => {
  mocks.hasNewVersion = true
  draw([repeat])
  await waitFor(() => expect(mocks.state).toHaveBeenCalled())
  await settle()
  expect(screen.getByRole('status').textContent).toContain('ระบบมีเวอร์ชันใหม่')
  expect(screen.getByRole('button', { name: 'โหลดใหม่' })).toBeTruthy()
  expect(screen.queryByText(repeat.title)).toBeNull()
})

it('a new version is shown when there is nothing to announce, and leaves a change open', async () => {
  mocks.hasNewVersion = true
  draw([])
  expect(await screen.findByText('ระบบมีเวอร์ชันใหม่')).toBeTruthy()
  cleanup()
  client = new QueryClient()
  draw([count])
  expect((await screen.findByRole('dialog')).textContent).toContain(count.title)
})

it('a failed first load stays quiet, also when a page refreshes every query later', async () => {
  mocks.state.mockRejectedValueOnce(new Error('502'))
  draw([count])
  await waitFor(() => expect(mocks.state).toHaveBeenCalledTimes(1))
  await settle()
  await act(() => client.invalidateQueries())
  await settle()
  expectNothingShown()
})

it('opened offline: nothing pops up when the connection comes back', async () => {
  onlineManager.setOnline(false)
  try {
    mocks.state.mockImplementation(async () => {
      if (!onlineManager.isOnline()) {
        throw new Error('offline')
      }
      return { readIds: [], accountCreatedAt: '2026-12-01T00:00:00.000Z' }
    })
    draw([count])
    await settle()
    act(() => onlineManager.setOnline(true))
    await settle()
    expectNothingShown()
  } finally {
    onlineManager.setOnline(true)
  }
})

it('a stray Enter cannot acknowledge a change: no button has the focus when it opens', async () => {
  draw([{ ...count, action: { label: 'ไปหน้าเบิก', path: '/requisitions/new' } }])
  const dialog = await screen.findByRole('dialog')
  expect(document.activeElement).toBe(dialog)
  const labels = [...dialog.querySelectorAll('button')].map((button) => button.textContent)
  expect(labels).toEqual(['รับทราบ', 'ไปหน้าเบิก'])
})
