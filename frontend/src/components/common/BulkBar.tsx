import { useState, type ReactNode } from 'react'
import { CheckSquare, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/common/DataTable'
import { cn } from '@/lib/utils'
import { notifyDataChanged } from '@/hooks/useFetch'
import { errorMessage } from '@/services/api'

/**
 * Always shown above a selectable list: "select all on this page (N)",
 * how many are selected (across pages), "select all N matching", the page's
 * bulk actions (children) and Clear.
 */
export function BulkBar<T extends { id: string }>({
  selected,
  onChange,
  pageRows,
  pageBusy,
  totalMatching,
  onSelectAllMatching,
  busy,
  children,
}: {
  selected: Map<string, T>
  onChange: (next: Map<string, T>) => void
  /** Rows on the current page, as shown. */
  pageRows: T[]
  /** The page is still loading (after a page or page-size change). */
  pageBusy?: boolean
  totalMatching: number
  onSelectAllMatching: () => Promise<void>
  busy?: boolean
  children: ReactNode
}) {
  const [loadingAll, setLoadingAll] = useState(false)
  const count = selected.size
  const onPage = pageRows.filter((r) => selected.has(r.id)).length
  const allOnPage = pageRows.length > 0 && onPage === pageRows.length
  const togglePage = (on: boolean) => {
    const next = new Map(selected)
    for (const r of pageRows) on ? next.set(r.id, r) : next.delete(r.id)
    onChange(next)
  }
  const canSelectMore = count < totalMatching && totalMatching > pageRows.length
  if (!pageRows.length && !count) return null
  return (
    <div
      className={cn('flex flex-wrap items-center gap-x-4 gap-y-2 border-b px-4 py-2.5 text-sm', count > 0 ? 'bg-primary/8' : 'bg-muted/20')}
      role="region"
      aria-label="Bulk actions"
    >
      <label className={cn('inline-flex cursor-pointer items-center gap-2 font-medium', pageBusy && 'pointer-events-none opacity-60')}>
        <Checkbox checked={allOnPage} indeterminate={onPage > 0} onChange={togglePage} label={allOnPage ? 'Clear selection on this page' : 'Select all on this page'} />
        <span>{`Select all on this page (${pageRows.length})`}</span>
      </label>
      <span className={cn('font-semibold tabular', !count && 'text-muted-foreground font-normal')}>{`${count} selected`}</span>
      {canSelectMore && (
        <button
          type="button"
          disabled={loadingAll}
          onClick={async () => {
            setLoadingAll(true)
            try {
              await onSelectAllMatching()
            } catch (e) {
              toast.error(errorMessage(e))
            } finally {
              setLoadingAll(false)
            }
          }}
          className="inline-flex items-center gap-1.5 font-medium text-primary hover:underline disabled:opacity-60"
        >
          {loadingAll ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckSquare className="h-4 w-4" />}
          {`Select all ${totalMatching}`}
        </button>
      )}
      <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto [&>button:first-child]:flex-1 sm:[&>button:first-child]:flex-none">
        {children}
        {count > 0 && (
          <Button size="sm" variant="ghost" onClick={() => onChange(new Map())} disabled={busy}>
            <X /> Clear
          </Button>
        )}
      </div>
    </div>
  )
}

/**
 * Apply one change to many rows, one at a time (each goes through the same
 * rules and ledger entries as a single change). Reports how many worked.
 */
export interface BulkResult {
  done: string[]
  failed: { id: string; error: string }[]
}

/** Rows per request: big enough to be quick, small enough to show progress. */
const BULK_CHUNK = 50

/**
 * Apply one change to many rows with a few large requests (the server changes
 * each row and sends one summary notification), instead of one request per row.
 */
export async function runBulk<T extends { id: string }>(
  rows: T[],
  send: (ids: string[]) => Promise<BulkResult>,
  done: (ok: number) => string,
  onProgress?: (n: number) => void,
) {
  let ok = 0
  const failures: string[] = []
  for (let i = 0; i < rows.length; i += BULK_CHUNK) {
    const ids = rows.slice(i, i + BULK_CHUNK).map((r) => r.id)
    try {
      const result = await send(ids)
      ok += result.done.length
      failures.push(...result.failed.map((f) => f.error))
    } catch (e) {
      failures.push(...ids.map(() => errorMessage(e)))
    }
    onProgress?.(Math.min(i + BULK_CHUNK, rows.length))
  }
  if (ok) toast.success(done(ok), failures.length ? { description: `${failures.length} could not be changed: ${failures[0]}` } : undefined)
  else if (failures.length) toast.error(`None could be changed: ${failures[0]}`)
  notifyDataChanged()
  return { ok, failed: failures.length }
}
