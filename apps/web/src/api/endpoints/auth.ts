import { axiosClient, refreshSession } from '../axiosClient'
import { withRateLimitRetry } from '../rateLimit'
import type { AuthResponse, AuthUser } from '@/types/auth'

export const authApi = {
  /** Sent again after a 429 from the hosting layer, which never reached the API (see rateLimit.ts). */
  login: (username: string, password: string) =>
    withRateLimitRetry(() => axiosClient.post<AuthResponse>('/auth/login', { username, password })).then(
      (response) => response.data,
    ),
  /** Deduplicated: concurrent callers share one request, see refreshSession. */
  refresh: refreshSession,
  logout: () => axiosClient.post('/auth/logout').then((response) => response.data),
  me: () => axiosClient.get<AuthUser>('/auth/me').then((response) => response.data),
  pinNav: (paths: string[]) => axiosClient.put('/auth/me/pinned-nav', { paths }).then((response) => response.data),
  changePassword: (currentPassword: string, newPassword: string) =>
    axiosClient.post('/auth/change-password', { currentPassword, newPassword }).then((response) => response.data),
}
