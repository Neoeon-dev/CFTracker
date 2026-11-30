import { supabase, supabaseConfigured } from './supabase'

const BASE = '/api/cfquest'

export class ApiError extends Error {
  constructor(message: string, public status: number, public code: string, public retryAfter?: number) {
    super(message)
  }
}

async function token(): Promise<string | null> {
  if (!supabaseConfigured) return null
  const { data } = await supabase().auth.getSession()
  return data.session?.access_token ?? null
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init
  const h = new Headers(headers)
  const t = await token()
  if (t) h.set('Authorization', `Bearer ${t}`)
  if (json !== undefined) h.set('Content-Type', 'application/json')

  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { ...rest, headers: h, body: json !== undefined ? JSON.stringify(json) : rest.body, cache: 'no-store' })
  } catch {
    throw new ApiError(navigator.onLine === false ? 'You are offline.' : 'Could not reach the server.', 0, 'network')
  }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) {
    const retry = Number(res.headers.get('Retry-After')) || undefined
    throw new ApiError(data.detail ?? `Request failed (${res.status})`, res.status, data.code ?? 'error', retry)
  }
  return data as T
}

export const get = <T>(path: string) => api<T>(path)
export const post = <T>(path: string, json?: unknown) => api<T>(path, { method: 'POST', json })
export const put = <T>(path: string, json?: unknown) => api<T>(path, { method: 'PUT', json })
export const patch = <T>(path: string, json?: unknown) => api<T>(path, { method: 'PATCH', json })
export const del = <T>(path: string) => api<T>(path, { method: 'DELETE' })
