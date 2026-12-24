import { AxiosError, AxiosHeaders, type InternalAxiosRequestConfig } from 'axios'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { withRateLimitRetry } from './rateLimit'

function httpError(status: number): AxiosError {
  const config: InternalAxiosRequestConfig = { headers: new AxiosHeaders() }
  return new AxiosError('failed', undefined, config, undefined, {
    status,
    statusText: '',
    headers: {},
    config,
    data: '',
  })
}

beforeEach(() => {
  vi.spyOn(console, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
})

/** A server that answers 429 until `wakesAtMs`, on a clock that only the waits move. */
function sleepingServer(wakesAtMs: number) {
  let clock = 0
  const send = vi.fn(() => (clock >= wakesAtMs ? Promise.resolve('ok') : Promise.reject(httpError(429))))
  const sleep = (ms: number) => {
    clock += ms
    return Promise.resolve()
  }
  return { send, sleep, elapsed: () => clock }
}

it('keeps trying while the sleeping server takes 35 seconds to wake', async () => {
  const server = sleepingServer(35_000)
  await expect(withRateLimitRetry(server.send, undefined, server.sleep)).resolves.toBe('ok')
})

it('gives up after about a minute, without flooding the server', async () => {
  const server = sleepingServer(Infinity)
  await expect(withRateLimitRetry(server.send, undefined, server.sleep)).rejects.toThrow('failed')
  expect(server.elapsed()).toBeGreaterThanOrEqual(60_000)
  expect(server.elapsed()).toBeLessThanOrEqual(75_000)
  expect(server.send.mock.calls.length).toBeLessThanOrEqual(8)
})

it('does not send a wrong password again', async () => {
  const send = vi.fn(() => Promise.reject(httpError(401)))
  await expect(withRateLimitRetry(send)).rejects.toThrow('failed')
  expect(send).toHaveBeenCalledTimes(1)
})
