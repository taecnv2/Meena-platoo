import { isAxiosError } from 'axios'

/**
 * Our API never answers 429; a 429 comes from the hosting layers in front of it (the Vercel
 * `/api` rewrite -> Render's edge), and so far only on `/auth/login` and `/auth/refresh`.
 * Such a request never reached the API, so sending it again is safe -- even for refresh,
 * whose cookie was not rotated.
 *
 * The usual cause is Render's free plan: the API sleeps after 15 idle minutes, takes 35-60
 * seconds to start, and until then the edge may answer 429 (`x-render-routing:
 * hibernate-rate-limited`). The retries therefore have to outlast a start-up.
 */

/** Waits before each retry, used when the reply has no usable Retry-After. About a minute in all. */
export const RATE_LIMIT_RETRY_DELAYS_MS = [1000, 2500, 5000, 10_000, 15_000, 15_000, 15_000]

/** Upper bound for one wait, whatever Retry-After asks for: the user is waiting on a spinner. */
const MAX_RETRY_WAIT_MS = 15_000

export function isRateLimited(error: unknown): boolean {
  return isAxiosError(error) && error.response?.status === 429
}

/** Retry-After in ms (seconds or an HTTP date), capped; `fallback` when absent or unreadable. */
export function retryAfterMs(error: unknown, fallback: number, now = Date.now()): number {
  const header: unknown = isAxiosError(error) ? error.response?.headers?.['retry-after'] : undefined
  let wait = fallback
  if (typeof header === 'string' && header.trim()) {
    const seconds = Number(header)
    if (Number.isFinite(seconds)) {
      wait = seconds * 1000
    } else {
      const date = Date.parse(header)
      if (!Number.isNaN(date)) {
        wait = date - now
      }
    }
  }
  return Math.min(Math.max(wait, 0), MAX_RETRY_WAIT_MS)
}

/** Logs which hosting layer sent the 429, so the cause can be traced from the browser console. */
export function logRateLimited(error: unknown): void {
  if (!isAxiosError(error) || !error.response) {
    return
  }
  const headers = error.response.headers ?? {}
  const pick = (name: string): unknown => headers[name]
  const body: unknown = error.response.data
  console.warn('[429] rate limited before reaching the API', {
    url: error.config?.url,
    server: pick('server'),
    'x-vercel-id': pick('x-vercel-id'),
    'x-vercel-error': pick('x-vercel-error'),
    'rndr-id': pick('rndr-id'),
    'x-render-routing': pick('x-render-routing'),
    'cf-mitigated': pick('cf-mitigated'),
    'x-render-origin-server': pick('x-render-origin-server'),
    'cf-ray': pick('cf-ray'),
    'retry-after': pick('retry-after'),
    body: typeof body === 'string' ? body.slice(0, 300) : body,
  })
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/** Sends the request again after each 429, waiting per `delays`; any other outcome returns at once. */
export async function withRateLimitRetry<T>(
  send: () => Promise<T>,
  delays: readonly number[] = RATE_LIMIT_RETRY_DELAYS_MS,
  sleep: (ms: number) => Promise<void> = defaultSleep,
): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await send()
    } catch (error) {
      if (!isRateLimited(error)) {
        throw error
      }
      logRateLimited(error)
      if (attempt >= delays.length) {
        throw error
      }
      await sleep(retryAfterMs(error, delays[attempt]))
    }
  }
}
