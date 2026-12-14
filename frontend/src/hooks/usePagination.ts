import { useEffect, useState } from 'react'

/** Page state that resets to page 1 whenever the filters change. */
export function usePagination(filterKey: string, pageSize = 20) {
  const [page, setPage] = useState(1)
  useEffect(() => setPage(1), [filterKey])
  return { page, setPage, pageSize }
}

/** Debounce a value (for search boxes). */
export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setDebounced(value), delay)
    return () => clearTimeout(t)
  }, [value, delay])
  return debounced
}
