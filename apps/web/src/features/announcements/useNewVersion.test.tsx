// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useNewVersion } from './useNewVersion'

const page = (hash: string) => `<script type="module" crossorigin src="/assets/index-${hash}.js"></script>`
const fetchPage = vi.fn()
let visibility = 'visible'

const comeBack = () => act(async () => void document.dispatchEvent(new Event('visibilitychange')))
const wait = (minutes: number) => act(() => vi.advanceTimersByTimeAsync(minutes * 60_000))
const serve = (hash: string, ok = true) => fetchPage.mockResolvedValue({ ok, text: () => Promise.resolve(page(hash)) })

beforeEach(() => {
  vi.useFakeTimers()
  visibility = 'visible'
  vi.spyOn(document, 'visibilityState', 'get').mockImplementation(() => visibility as DocumentVisibilityState)
  vi.stubGlobal('fetch', fetchPage.mockReset())
  const script = document.createElement('script')
  script.type = 'module'
  script.src = '/assets/index-old.js'
  document.head.replaceChildren(script)
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

it('checks on coming back to the tab, and stops once a new version is found', async () => {
  serve('old')
  const { result } = renderHook(() => useNewVersion())
  expect(fetchPage).not.toHaveBeenCalled()
  await comeBack()
  expect(fetchPage).toHaveBeenCalledWith('/index.html', { cache: 'no-store' })
  expect(result.current).toBe(false)
  serve('new')
  await comeBack()
  expect(result.current).toBe(true)
  await comeBack()
  await wait(31)
  expect(fetchPage).toHaveBeenCalledTimes(2)
})

it('checks every 30 minutes, but only while the tab is on screen', async () => {
  serve('old')
  renderHook(() => useNewVersion())
  await wait(30)
  expect(fetchPage).toHaveBeenCalledTimes(1)
  visibility = 'hidden'
  await comeBack()
  await wait(30)
  expect(fetchPage).toHaveBeenCalledTimes(1)
})

it('ignores an error answer, and stops when the layout goes away', async () => {
  serve('new', false)
  const { result, unmount } = renderHook(() => useNewVersion())
  await comeBack()
  expect(result.current).toBe(false)
  unmount()
  await comeBack()
  await wait(31)
  expect(fetchPage).toHaveBeenCalledTimes(1)
})
