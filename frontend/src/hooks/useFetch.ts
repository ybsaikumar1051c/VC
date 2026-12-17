import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '@/services/api'
import { useAuth } from './useAuth'

const DATA_CHANGED = 'vf:data-changed'

/** Tell every mounted useFetch to refetch (call after a successful mutation). */
export function notifyDataChanged() {
  window.dispatchEvent(new Event(DATA_CHANGED))
}

// Last result per page (opt-in with `cacheKey`), so going back to a page shows
// it at once while fresh data loads. Kept in memory only, per signed-in user.
const MAX_CACHED = 40
const cache = new Map<string, unknown>()
function remember(key: string, value: unknown) {
  cache.delete(key)
  cache.set(key, value)
  if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value as string)
}

/**
 * Minimal data-fetching hook: refetches when `deps` or the selected festival
 * change, and quietly in the background after any mutation. Stale responses
 * from earlier requests are ignored. With `cacheKey` (unique per page/list),
 * the last result for the same deps is shown at once and refreshed quietly.
 */
export function useFetch<T>(fetcher: () => Promise<T>, deps: unknown[] = [], opts: { enabled?: boolean; cacheKey?: string } = {}) {
  const { festivalId, me } = useAuth()
  const enabled = opts.enabled ?? true
  const key = opts.cacheKey ? `${me?.user.id ?? ''}|${festivalId ?? ''}|${opts.cacheKey}|${JSON.stringify(deps)}` : null
  const keyRef = useRef(key)
  keyRef.current = key
  const cached = key && cache.has(key) ? (cache.get(key) as T) : null
  const [data, setDataState] = useState<T | null>(cached)
  const setData: typeof setDataState = useCallback((value) => {
    setDataState((prev) => {
      const next = typeof value === 'function' ? (value as (p: T | null) => T | null)(prev) : value
      if (keyRef.current && next !== null) remember(keyRef.current, next)
      return next
    })
  }, [])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(enabled && cached === null)
  const [refreshing, setRefreshing] = useState(false)
  const requestId = useRef(0)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher

  const run = useCallback(
    async (background = false) => {
      if (!enabled) return
      const id = ++requestId.current
      const hit = keyRef.current && cache.has(keyRef.current)
      if (hit) setDataState(cache.get(keyRef.current!) as T) // new filters seen before: show them at once
      if (background || hit) setRefreshing(true)
      else setLoading(true)
      try {
        const result = await fetcherRef.current()
        if (id === requestId.current) {
          setData(result)
          setError(null)
        }
      } catch (e) {
        if (id === requestId.current) setError(errorMessage(e))
      } finally {
        if (id === requestId.current) {
          setLoading(false)
          setRefreshing(false)
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [enabled, festivalId, ...deps],
  )

  useEffect(() => {
    void run(data !== null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run])

  useEffect(() => {
    const onChange = () => void run(true)
    window.addEventListener(DATA_CHANGED, onChange)
    return () => window.removeEventListener(DATA_CHANGED, onChange)
  }, [run])

  return { data, error, loading, refreshing, reload: () => run(true), setData }
}
