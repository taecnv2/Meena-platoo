import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { getAccessToken, setAccessToken } from './tokenStore'
import type { AuthResponse } from '@/types/auth'
import { isRateLimited, withRateLimitRetry } from './rateLimit'

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined) ?? 'http://localhost:3000/api'

export const axiosClient = axios.create({
  baseURL: API_URL,
  withCredentials: true,
})

interface Envelope {
  success: true
  data: unknown
}

function isEnvelope(value: unknown): value is Envelope {
  return typeof value === 'object' && value !== null && 'success' in value && 'data' in value
}

axiosClient.interceptors.request.use((config) => {
  const token = getAccessToken()
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`)
  }
  return config
})

let refreshPromise: Promise<AuthResponse> | null = null

/**
 * Exchanges the refresh cookie for a new access token. The server rotates the refresh token on
 * every call, so two calls sent with the same cookie make the second one fail ("เซสชันหมดอายุ")
 * and log the user out. Every caller (app start-up, which React StrictMode runs twice in dev,
 * and the 401 retry below) therefore shares one in-flight request.
 */
export function refreshSession(): Promise<AuthResponse> {
  // A 429 is sent by the hosting layer before the API sees the request, so the cookie is
  // still unused and the same refresh can be sent again (see rateLimit.ts).
  refreshPromise ??= withRateLimitRetry(() =>
    axios.post<Envelope>(`${API_URL}/auth/refresh`, {}, { withCredentials: true }),
  )
    .then((response) => {
      const data = response.data.data as AuthResponse
      setAccessToken(data.accessToken)
      return data
    })
    .finally(() => {
      refreshPromise = null
    })
  return refreshPromise
}

type RetriableConfig = InternalAxiosRequestConfig & { _retry?: boolean }

axiosClient.interceptors.response.use(
  (response) => {
    if (isEnvelope(response.data)) {
      response.data = response.data.data
    }
    return response
  },
  async (error: AxiosError) => {
    const originalRequest = error.config as RetriableConfig | undefined
    const isAuthRoute = originalRequest?.url?.includes('/auth/login') || originalRequest?.url?.includes('/auth/refresh')

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry && !isAuthRoute) {
      originalRequest._retry = true
      try {
        const { accessToken: token } = await refreshSession()
        originalRequest.headers.set('Authorization', `Bearer ${token}`)
        return await axiosClient(originalRequest)
      } catch (refreshError) {
        if (isRateLimited(refreshError)) {
          // Still rate limited after the retries: the session itself may be fine, so keep the
          // user here and let the next request try the refresh again instead of logging out.
          return Promise.reject(refreshError as Error)
        }
        setAccessToken(null)
        if (window.location.pathname !== '/login') {
          window.location.href = '/login'
        }
        return Promise.reject(refreshError as Error)
      }
    }
    return Promise.reject(error)
  },
)
