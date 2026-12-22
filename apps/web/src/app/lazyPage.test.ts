import { describe, expect, it, vi } from 'vitest'
import { loadOptional, loadOrReload } from './lazyPage'

function fakeBrowser() {
  const values = new Map<string, string>()
  return {
    storage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    },
    reload: vi.fn(),
    isOnline: () => true,
  }
}
const missingChunk = () => Promise.reject(new Error('Failed to fetch dynamically imported module'))

describe('loadOrReload', () => {
  it('reloads once when a page file is gone after a new release', async () => {
    const browser = fakeBrowser()
    void loadOrReload(missingChunk, browser)
    await vi.waitFor(() => expect(browser.reload).toHaveBeenCalledTimes(1))
  })

  it('reports the error instead of reloading again when the reload did not help', async () => {
    const browser = fakeBrowser()
    void loadOrReload(missingChunk, browser)
    await vi.waitFor(() => expect(browser.reload).toHaveBeenCalledTimes(1))
    await expect(loadOrReload(missingChunk, browser)).rejects.toThrow('Failed to fetch')
    expect(browser.reload).toHaveBeenCalledTimes(1)
  })

  it('stays in the app when there is no internet', async () => {
    const browser = { ...fakeBrowser(), isOnline: () => false }
    await expect(loadOrReload(missingChunk, browser)).rejects.toThrow('Failed to fetch')
    expect(browser.reload).not.toHaveBeenCalled()
  })

  it('may reload again for a later release once a page has loaded', async () => {
    const browser = fakeBrowser()
    void loadOrReload(missingChunk, browser)
    await vi.waitFor(() => expect(browser.reload).toHaveBeenCalledTimes(1))
    await expect(loadOrReload(() => Promise.resolve('page'), browser)).resolves.toBe('page')
    void loadOrReload(missingChunk, browser)
    await vi.waitFor(() => expect(browser.reload).toHaveBeenCalledTimes(2))
  })
})

describe('loadOptional', () => {
  it('draws nothing, and does not fail, when the file is gone after a new release', async () => {
    const { default: Missing } = await loadOptional(missingChunk)
    expect(Missing()).toBeNull()
  })
})
