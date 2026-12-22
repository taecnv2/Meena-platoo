import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { authApi } from '@/api/endpoints/auth'
import { setAccessToken } from '@/api/tokenStore'
import type { AuthUser } from '@/types/auth'

interface AuthContextValue {
  user: AuthUser | null
  isLoading: boolean
  isAuthenticated: boolean
  login: (username: string, password: string) => Promise<AuthUser>
  logout: () => Promise<void>
  completePasswordChange: () => void
  /** Does nothing if someone else has signed in since. */
  setPinnedNav: (userId: string, paths: string[]) => void
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const queryClient = useQueryClient()

  useEffect(() => {
    let cancelled = false
    async function bootstrap() {
      try {
        const result = await authApi.refresh()
        if (!cancelled) {
          setAccessToken(result.accessToken)
          setUser(result.user)
        }
      } catch {
        if (!cancelled) {
          setAccessToken(null)
          setUser(null)
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }
    void bootstrap()
    return () => {
      cancelled = true
    }
  }, [])

  const login = useCallback(async (username: string, password: string) => {
    const result = await authApi.login(username, password)
    // On a shared device the next person must never see data loaded for the previous one.
    queryClient.clear()
    setAccessToken(result.accessToken)
    setUser(result.user)
    return result.user
  }, [queryClient])

  const logout = useCallback(async () => {
    try {
      await authApi.logout()
    } finally {
      setAccessToken(null)
      setUser(null)
      queryClient.clear()
    }
  }, [queryClient])

  const completePasswordChange = useCallback(() => {
    setUser((prev) => (prev ? { ...prev, mustChangePassword: false } : prev))
  }, [])

  const setPinnedNav = useCallback((userId: string, paths: string[]) => {
    setUser((prev) => (prev?.id === userId ? { ...prev, pinnedNavPaths: paths } : prev))
  }, [])

  return (
    <AuthContext.Provider
      value={{ user, isLoading, isAuthenticated: user !== null, login, logout, completePasswordChange, setPinnedNav }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider')
  }
  return context
}
