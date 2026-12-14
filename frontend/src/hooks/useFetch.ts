import { useCallback, useEffect, useRef, useState } from 'react'
import { errorMessage } from '@/services/api'
import { useAuth } from './useAuth'

const DATA_CHANGED = 'vf:data-changed'

/** Tell every mounted useFetch to refetch (call after a successful mutation). */
export function notifyDataChanged() {
  window.dispatchEvent(new Event(DATA_CHANGED))
}

/**
 * Minimal data-fetching hook: refetches when `deps` or the selected festival
 * change, and quietly in the background after any mutation. Stale responses
 * from earlier requests are ignored.
 */
export function useFetch<T>(fetcher: () => Promise<T>, deps: unknown[] = [], opts: { enabled?: boolean } = {}) {
  const { festivalId } = useAuth()
  const enabled = opts.enabled ?? true
  const [data, setData] = useState<T | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(enabled)
  const [refreshing, setRefreshing] = useState(false)
  const requestId = useRef(0)
  const fetcherRef = useRef(fetcher)
  fetcherRef.current = fetcher

  const run = useCallback(
    async (background = false) => {
      if (!enabled) return
      const id = ++requestId.current
      if (background) setRefreshing(true)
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
