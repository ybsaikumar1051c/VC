import { useState, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckSquare, Loader2, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { notifyDataChanged } from '@/hooks/useFetch'
import { errorMessage } from '@/services/api'

/**
 * Shown above a list while rows are selected: how many, "select all N
 * matching", clear, and the page's bulk actions (children).
 */
export function BulkBar({
  count,
  pageCount,
  totalMatching,
  onSelectAllMatching,
  onClear,
  busy,
  children,
}: {
  count: number
  /** Rows on the current page (to offer "select all matching" once the page is selected). */
  pageCount: number
  totalMatching: number
  onSelectAllMatching: () => Promise<void>
  onClear: () => void
  busy?: boolean
  children: ReactNode
}) {
  const [loadingAll, setLoadingAll] = useState(false)
  const canSelectMore = count >= pageCount && count < totalMatching
  return (
    <AnimatePresence>
      {count > 0 && (
        <motion.div
          initial={{ opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b bg-primary/8 px-4 py-2.5 text-sm"
          role="region"
          aria-label="Bulk actions"
        >
          <span className="font-semibold">{`${count} selected`}</span>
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
          <div className="ml-auto flex flex-wrap items-center gap-2">
            {children}
            <Button size="sm" variant="ghost" onClick={onClear} disabled={busy}>
              <X /> Clear
            </Button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}

/**
 * Apply one change to many rows, one at a time (each goes through the same
 * rules and ledger entries as a single change). Reports how many worked.
 */
export async function runBulk<T>(rows: T[], apply: (row: T) => Promise<unknown>, done: (ok: number) => string, onProgress?: (n: number) => void) {
  let ok = 0
  const failures: string[] = []
  for (const [i, row] of rows.entries()) {
    try {
      await apply(row)
      ok++
    } catch (e) {
      failures.push(errorMessage(e))
    }
    onProgress?.(i + 1)
  }
  if (ok) toast.success(done(ok), failures.length ? { description: `${failures.length} could not be changed: ${failures[0]}` } : undefined)
  else if (failures.length) toast.error(`None could be changed: ${failures[0]}`)
  notifyDataChanged()
  return { ok, failed: failures.length }
}
