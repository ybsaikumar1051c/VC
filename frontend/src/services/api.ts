import axios, { AxiosError, type AxiosRequestConfig } from 'axios'
import { config, DEMO_MODE } from '@/lib/config'
import { supabase } from '@/lib/supabase'
import { mockAdapter } from '@/mock/mockServer'

const FESTIVAL_KEY = 'vf-festival'

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public code: string,
    public details?: { field: string; message: string }[],
  ) {
    super(message)
  }
}

export const festivalStore = {
  get: (): string | null => localStorage.getItem(FESTIVAL_KEY),
  set: (id: string | null) => (id ? localStorage.setItem(FESTIVAL_KEY, id) : localStorage.removeItem(FESTIVAL_KEY)),
}

export const api = axios.create({
  baseURL: `${config.apiUrl}/api/v1`,
  timeout: 30_000,
  ...(DEMO_MODE ? { adapter: mockAdapter } : {}),
})

api.interceptors.request.use(async (req) => {
  if (supabase) {
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (token) req.headers.set('Authorization', `Bearer ${token}`)
  }
  const festivalId = festivalStore.get()
  if (festivalId && !req.headers.has('X-Festival-Id')) req.headers.set('X-Festival-Id', festivalId)
  // Drop unset filters ("All" = empty string) instead of sending ?status=&payment_mode=
  if (req.params && typeof req.params === 'object') {
    req.params = Object.fromEntries(Object.entries(req.params).filter(([, v]) => v !== '' && v !== null && v !== undefined))
  }
  return req
})

api.interceptors.response.use(
  (res) => res,
  (error: AxiosError<{ error?: { code: string; message: string; details?: { field: string; message: string }[] } }>) => {
    if (!error.response) {
      return Promise.reject(new ApiError('Cannot reach the server. Check your internet connection.', 0, 'network_error'))
    }
    const payload = error.response.data?.error
    const apiError = new ApiError(payload?.message ?? 'Something went wrong.', error.response.status, payload?.code ?? 'error', payload?.details)
    if (error.response.status === 401) window.dispatchEvent(new CustomEvent('vf:unauthorized'))
    return Promise.reject(apiError)
  },
)

/** Typed helpers that unwrap `data`. */
export const http = {
  get: <T>(url: string, cfg?: AxiosRequestConfig) => api.get<T>(url, cfg).then((r) => r.data),
  post: <T>(url: string, body?: unknown, cfg?: AxiosRequestConfig) => api.post<T>(url, body, cfg).then((r) => r.data),
  patch: <T>(url: string, body?: unknown, cfg?: AxiosRequestConfig) => api.patch<T>(url, body, cfg).then((r) => r.data),
}

export const withIdempotency = (key: string): AxiosRequestConfig => ({ headers: { 'Idempotency-Key': key } })

export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.details?.length) return error.details.map((d) => (d.field ? `${d.field}: ${d.message}` : d.message)).join(' · ')
    return error.message
  }
  if (error instanceof Error) return error.message
  return 'Something went wrong.'
}
