// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { ServerWakingNotice } from './ServerWakingNotice'

afterEach(() => {
  vi.useRealTimers()
})

it('explains the wait only once it is longer than usual', () => {
  vi.useFakeTimers()
  render(<ServerWakingNotice />)
  expect(screen.getByRole('status').textContent).toBe('')
  act(() => {
    vi.advanceTimersByTime(5000)
  })
  expect(screen.getByRole('status').textContent).toContain('ระบบกำลังเริ่มทำงาน')
})
