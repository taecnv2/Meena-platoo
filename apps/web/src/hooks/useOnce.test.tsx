// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { expect, it, vi } from 'vitest'
import { useOnce } from './useOnce'

it('ignores a second press until the first one has finished, even after a failure', async () => {
  let finish: () => void = () => {}
  const action = vi.fn((_quantity: number) => new Promise<void>((resolve) => (finish = resolve)))
  const { result } = renderHook(() => useOnce())
  const save = result.current(action)
  const first = save(1)
  await save(2)
  expect(action.mock.calls).toEqual([[1]])
  finish()
  await first
  action.mockRejectedValueOnce(new Error('offline'))
  await expect(save(3)).rejects.toThrow('offline')
  void save(4)
  expect(action.mock.calls.at(-1)).toEqual([4])
})
