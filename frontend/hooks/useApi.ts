'use client'

import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react'
import { ApiError, get } from '../lib/api'

type Entry = { data?: unknown; error?: ApiError; loading: boolean; at: number; promise?: Promise<void> }

const cache = new Map<string, Entry>()
const listeners = new Set<() => void>()
const EMPTY: Entry = { loading: true, at: 0 }

function emit() {
  listeners.forEach(l => l())
}

function load(key: string): Promise<void> {
  const existing = cache.get(key)
  if (existing?.promise) return existing.promise
  const promise = get<unknown>(key)
    .then(data => { cache.set(key, { data, loading: false, at: Date.now() }) })
    .catch((error: unknown) => {
      const err = error instanceof ApiError ? error : new ApiError(String(error), 0, 'error')
      cache.set(key, { data: cache.get(key)?.data, error: err, loading: false, at: Date.now() })
    })
    .finally(emit)
  cache.set(key, { ...(existing ?? EMPTY), loading: true, promise })
  emit()
  return promise
}

/** Revalidate cached resources whose path starts with one of the prefixes. */
export function invalidate(...prefixes: string[]) {
  for (const key of [...cache.keys()]) {
    if (prefixes.length === 0 || prefixes.some(p => key.startsWith(p))) void load(key)
  }
}

export function clearApiCache() {
  cache.clear()
  emit()
}

/** Stale-while-revalidate fetch: cached data renders instantly, then refreshes. */
export function useApi<T>(path: string | null, { maxAgeMs = 30_000 } = {}) {
  const subscribe = useCallback((cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb) } }, [])
  const entry = useSyncExternalStore(subscribe, () => (path ? cache.get(path) ?? EMPTY : EMPTY), () => EMPTY)
  const pathRef = useRef(path)
  pathRef.current = path

  useEffect(() => {
    if (!path) return
    const e = cache.get(path)
    if (!e || (!e.loading && Date.now() - e.at > maxAgeMs) || (e.error && !e.loading)) void load(path)
  }, [path, maxAgeMs])

  const refetch = useCallback(() => (pathRef.current ? load(pathRef.current) : Promise.resolve()), [])
  return {
    data: entry.data as T | undefined,
    error: entry.error,
    loading: entry.loading && entry.data === undefined,
    refreshing: entry.loading && entry.data !== undefined,
    refetch,
  }
}
