import { useEffect, useState } from 'react'
import { hasNewVersion } from './newVersion'

const CHECK_EVERY_MS = 30 * 60 * 1000

async function loadLatestPage(): Promise<string> {
  const response = await fetch('/index.html', { cache: 'no-store' })
  if (!response.ok) {
    throw new Error(`index.html answered ${response.status}`)
  }
  return response.text()
}

function loadedScripts(): string[] {
  return [...document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]')].map(
    (script) => new URL(script.src).pathname,
  )
}

/** Whether a release went out since this tab was loaded. Checked on coming back to it, and now and then. */
export function useNewVersion(): boolean {
  const [isOutdated, setIsOutdated] = useState(false)

  useEffect(() => {
    if (isOutdated) {
      return
    }
    let isActive = true
    const check = async () => {
      if (document.visibilityState === 'visible' && (await hasNewVersion(loadedScripts(), loadLatestPage)) && isActive) {
        setIsOutdated(true)
      }
    }
    const onVisibilityChange = () => void check()
    document.addEventListener('visibilitychange', onVisibilityChange)
    const timer = window.setInterval(onVisibilityChange, CHECK_EVERY_MS)
    return () => {
      isActive = false
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.clearInterval(timer)
    }
  }, [isOutdated])

  return isOutdated
}
