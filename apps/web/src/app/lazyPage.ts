import { lazy, type ComponentType, type LazyExoticComponent, type ReactNode } from 'react'

const RELOADED_KEY = 'meena.page.reloaded'

interface Browser {
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  reload: () => void
  isOnline: () => boolean
}

/**
 * After a release the old page files are gone, so a tab left open can't load a page it has not
 * visited yet. One reload picks up the new release; if that does not help, the error is reported.
 */
export async function loadOrReload<T>(load: () => Promise<T>, browser: Browser): Promise<T> {
  try {
    const loaded = await load()
    browser.storage.removeItem(RELOADED_KEY)
    return loaded
  } catch (error) {
    // Offline, a reload would trade the app for the browser's own error page.
    if (!browser.isOnline() || browser.storage.getItem(RELOADED_KEY)) {
      browser.storage.removeItem(RELOADED_KEY)
      throw error
    }
    browser.storage.setItem(RELOADED_KEY, '1')
    browser.reload()
    // The page is going away: stay on the spinner rather than flash an error.
    return new Promise<T>(() => {})
  }
}

export type LazyPage = LazyExoticComponent<ComponentType> & { preload: () => void }

/** A page downloaded on first visit. `preload` fetches it early and never reloads or fails. */
export function lazyPage<K extends string>(load: () => Promise<Record<K, ComponentType>>, name: K): LazyPage {
  const page = lazy(async () => {
    const module = await loadOrReload(load, {
      storage: sessionStorage,
      reload: () => window.location.reload(),
      isOnline: () => navigator.onLine,
    })
    return { default: module[name] }
  })
  return Object.assign(page, {
    preload: () => {
      load().catch(() => {})
    },
  })
}

/**
 * For an extra around the page, such as the announcement bar: in a tab left open over a release its
 * file is gone, and the page itself must keep working, so it is left out instead of failing.
 */
export function loadOptional(load: () => Promise<{ default: () => ReactNode }>): Promise<{ default: () => ReactNode }> {
  return load().catch(() => ({ default: () => null }))
}
