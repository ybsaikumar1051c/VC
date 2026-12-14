import { useCallback, useEffect, useState } from 'react'

export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100, 200, 1000] as const

function readSize(storageKey: string, fallback: number): number {
  try {
    const saved = Number(localStorage.getItem(`vf-page-size:${storageKey}`))
    return (PAGE_SIZE_OPTIONS as readonly number[]).includes(saved) ? saved : fallback
  } catch {
    return fallback
  }
}

/**
 * Page + page-size state for a list. The page resets to 1 whenever the filters
 * or the page size change; the chosen size is remembered per list.
 */
export function usePagination(filterKey: string, storageKey: string, defaultSize = 20) {
  const [page, setPage] = useState(1)
  const [pageSize, setPageSizeState] = useState(() => readSize(storageKey, defaultSize))
  useEffect(() => setPage(1), [filterKey])

  const setPageSize = useCallback(
    (size: number) => {
      setPageSizeState(size)
      setPage(1)
      try {
        localStorage.setItem(`vf-page-size:${storageKey}`, String(size))
      } catch {
        /* storage unavailable */
      }
    },
    [storageKey],
  )

  return { page, setPage, pageSize, setPageSize }
}

/** Fetch every page of a list (for exports), 1,000 rows per request. */
export async function fetchAllPages<T>(fetchPage: (page: number, pageSize: number) => Promise<{ items: T[]; total: number }>): Promise<T[]> {
  const rows: T[] = []
  for (let p = 1; p <= 100; p++) {
    const res = await fetchPage(p, 1000)
    rows.push(...res.items)
    if (rows.length >= res.total || res.items.length === 0) break
  }
  return rows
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
