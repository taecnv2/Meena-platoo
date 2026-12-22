// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { ToastProvider } from '@/components/Toast'
import { useSaveAction } from './useSaveAction'

const client = new QueryClient()
const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={client}>
    <ToastProvider>{children}</ToastProvider>
  </QueryClientProvider>
)

describe('useSaveAction', () => {
  afterEach(cleanup)

  it('sends a double click once, and refreshes what changed', async () => {
    client.setQueryData(['units'], [])
    let finish: (value: string) => void = () => {}
    const action = vi.fn((_name: string) => new Promise<string>((resolve) => (finish = resolve)))
    const onSuccess = vi.fn()
    const { result } = renderHook(
      () => useSaveAction({ action, success: (name) => `บันทึก ${name} แล้ว`, changed: ['unitsChanged'], onSuccess }),
      { wrapper },
    )
    let runs: Array<Promise<boolean>> = []
    await act(async () => {
      runs = [result.current.run('กก.'), result.current.run('กก.')]
      await Promise.resolve()
    })
    expect(action).toHaveBeenCalledTimes(1)
    await vi.waitFor(() => expect(result.current.isSaving).toBe(true))
    await act(async () => finish('กก.'))
    expect(await Promise.all(runs)).toEqual([true, false])
    expect(onSuccess).toHaveBeenCalledWith('กก.', 'กก.')
    expect(client.getQueryState(['units'])?.isInvalidated).toBe(true)
    expect(screen.getByText('บันทึก กก. แล้ว')).toBeTruthy()
    await vi.waitFor(() => expect(result.current.isSaving).toBe(false))
  })

  it('shows why it failed and lets the user try again', async () => {
    const action = vi.fn().mockRejectedValueOnce(new Error('สต๊อกไม่เพียงพอ')).mockResolvedValueOnce('ok')
    const onSuccess = vi.fn()
    const { result } = renderHook(() => useSaveAction({ action, success: 'สำเร็จ', changed: [], onSuccess }), { wrapper })
    await act(async () => {
      expect(await result.current.run()).toBe(false)
    })
    expect(screen.getByText('สต๊อกไม่เพียงพอ')).toBeTruthy()
    expect(onSuccess).not.toHaveBeenCalled()
    await act(async () => {
      expect(await result.current.run()).toBe(true)
    })
  })

  it('saves when there is nothing to do afterwards', async () => {
    const action = vi.fn().mockResolvedValue('ok')
    const { result } = renderHook(() => useSaveAction({ action, success: 'ปิดใช้งานแล้ว', changed: [] }), { wrapper })
    await act(async () => {
      expect(await result.current.run('user-1')).toBe(true)
    })
    expect(action).toHaveBeenCalledWith('user-1')
    expect(screen.getByText('ปิดใช้งานแล้ว')).toBeTruthy()
  })
})
