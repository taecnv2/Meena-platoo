// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, cleanup, renderHook, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { authApi } from '@/api/endpoints/auth'
import { ToastProvider } from '@/components/Toast'
import { AuthProvider } from '@/features/auth/AuthContext'
import { usePinnedNav } from './usePinnedNav'

const wrapper = ({ children }: { children: ReactNode }) => (
  <QueryClientProvider client={new QueryClient()}>
    <ToastProvider>
      <AuthProvider>{children}</AuthProvider>
    </ToastProvider>
  </QueryClientProvider>
)

const user = {
  id: 'u1',
  username: 'cook',
  roleId: 'r1',
  roleName: 'COOK',
  permissions: [],
  zoneIds: [],
  isSuperScope: true,
  mustChangePassword: false,
  pinnedNavPaths: ['/waste', '/gone'],
}

describe('usePinnedNav', () => {
  const pinNav = vi.spyOn(authApi, 'pinNav')
  beforeEach(() => {
    pinNav.mockReset().mockResolvedValue({ success: true })
    vi.spyOn(authApi, 'refresh').mockResolvedValue({ accessToken: 't', user })
  })
  afterEach(cleanup)

  const open = async () => {
    const { result } = renderHook(() => usePinnedNav(), { wrapper })
    await vi.waitFor(() => expect(result.current.pins).toHaveLength(1))
    return { result, paths: () => result.current.pins.map((pin) => pin.path) }
  }

  it('saves once on leaving, without the page that no longer exists', async () => {
    const { result, paths } = await open()
    act(() => result.current.startEditing())
    act(() => result.current.toggle('/requisitions'))
    act(() => result.current.move('/requisitions', -1))
    expect(pinNav).not.toHaveBeenCalled()
    await act(async () => result.current.finishEditing())
    expect(pinNav.mock.calls.map(([sent]) => sent)).toEqual([['/requisitions', '/waste']])
    expect(result.current.isEditing).toBe(false)
    expect(paths()).toEqual(['/requisitions', '/waste'])
  })

  it('sends nothing when nothing changed or nothing was being edited', async () => {
    const { result } = await open()
    await act(async () => result.current.finishEditing())
    act(() => result.current.startEditing())
    await act(async () => result.current.finishEditing())
    expect(pinNav).not.toHaveBeenCalled()
  })

  it('puts the old pins back when saving fails, and says so', async () => {
    pinNav.mockRejectedValue(new Error('offline'))
    const { result, paths } = await open()
    act(() => result.current.startEditing())
    act(() => result.current.toggle('/requisitions'))
    await act(async () => result.current.finishEditing())
    await vi.waitFor(() => expect(paths()).toEqual(['/waste']))
    expect(screen.getByRole('alert')).toBeTruthy()
  })
})
