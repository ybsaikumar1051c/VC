import { useEffect, useRef, type ReactNode } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { useNavigate } from 'react-router-dom'
import { cn } from '@/lib/utils'
import { TableSkeleton } from './Loader'

export interface Column<T> {
  key: string
  header: string
  cell: (row: T) => ReactNode
  className?: string
  align?: 'left' | 'right'
}

/** Checkbox selection for bulk actions: the page passes the selected rows (by id). */
export interface Selection<T> {
  selected: Map<string, T>
  onChange: (next: Map<string, T>) => void
}

export function Checkbox({ checked, indeterminate, onChange, label, className }: { checked: boolean; indeterminate?: boolean; onChange: (checked: boolean) => void; label: string; className?: string }) {
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = !!indeterminate && !checked
  }, [indeterminate, checked])
  return (
    <input
      ref={ref}
      type="checkbox"
      aria-label={label}
      checked={checked}
      onChange={(e) => onChange(e.target.checked)}
      onClick={(e) => e.stopPropagation()}
      className={cn('h-[18px] w-[18px] shrink-0 cursor-pointer rounded accent-[hsl(var(--primary))]', className)}
    />
  )
}

/**
 * Table on desktop, stacked cards on phones. Rows animate in with a stagger
 * and are clickable when `rowHref` is given.
 */
export function DataTable<T extends { id: string }>({
  rows,
  columns,
  mobile,
  rowHref,
  loading,
  empty,
  refreshing,
  selection,
}: {
  rows: T[] | undefined
  columns: Column<T>[]
  mobile: (row: T) => ReactNode
  rowHref?: (row: T) => string
  loading?: boolean
  empty?: ReactNode
  refreshing?: boolean
  selection?: Selection<T>
}) {
  const navigate = useNavigate()
  if (loading && !rows) return <TableSkeleton />
  if (!rows?.length) return <>{empty}</>

  const sel = selection?.selected
  const onPage = rows.filter((r) => sel?.has(r.id)).length
  const allOnPage = onPage === rows.length
  const toggle = (row: T, on: boolean) => {
    if (!selection) return
    const next = new Map(selection.selected)
    if (on) next.set(row.id, row)
    else next.delete(row.id)
    selection.onChange(next)
  }
  const togglePage = (on: boolean) => {
    if (!selection) return
    const next = new Map(selection.selected)
    for (const r of rows) on ? next.set(r.id, r) : next.delete(r.id)
    selection.onChange(next)
  }
  const pageBox = selection && (
    <Checkbox checked={allOnPage} indeterminate={onPage > 0} onChange={togglePage} label={allOnPage ? 'Clear selection on this page' : 'Select all on this page'} />
  )

  return (
    <div className={cn('transition-opacity', refreshing && 'opacity-70')}>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
              {selection && <th className="w-10 py-3 pl-4 pr-0 text-left">{pageBox}</th>}
              {columns.map((c) => (
                <th key={c.key} className={cn('px-4 py-3 font-semibold', c.align === 'right' ? 'text-right' : 'text-left', c.className)}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <AnimatePresence initial={true}>
              {rows.map((row, i) => (
                <motion.tr
                  key={row.id}
                  layout="position"
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 12) * 0.025 } }}
                  exit={{ opacity: 0 }}
                  onClick={rowHref ? () => navigate(rowHref(row)) : undefined}
                  className={cn('border-b last:border-0 transition-colors', rowHref && 'cursor-pointer hover:bg-accent/40', sel?.has(row.id) && 'bg-primary/5')}
                >
                  {selection && (
                    <td className="w-10 py-3 pl-4 pr-0" onClick={(e) => e.stopPropagation()}>
                      <Checkbox checked={!!sel?.has(row.id)} onChange={(on) => toggle(row, on)} label="Select" />
                    </td>
                  )}
                  {columns.map((c) => (
                    <td key={c.key} className={cn('px-4 py-3', c.align === 'right' && 'text-right', c.className)}>
                      {c.cell(row)}
                    </td>
                  ))}
                </motion.tr>
              ))}
            </AnimatePresence>
          </tbody>
        </table>
      </div>

      <ul className="divide-y md:hidden">
        {selection && (
          <li className="flex items-center gap-3 bg-muted/30 px-4 py-2 text-sm">
            {pageBox}
            <span className="text-muted-foreground">{allOnPage ? 'All on this page selected' : 'Select all on this page'}</span>
          </li>
        )}
        {rows.map((row, i) => (
          <motion.li
            key={row.id}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0, transition: { delay: Math.min(i, 10) * 0.03 } }}
            onClick={rowHref ? () => navigate(rowHref(row)) : undefined}
            className={cn('px-4 py-3', rowHref && 'cursor-pointer active:bg-accent/50', selection && 'flex items-center gap-3', sel?.has(row.id) && 'bg-primary/5')}
          >
            {selection ? (
              <>
                <Checkbox checked={!!sel?.has(row.id)} onChange={(on) => toggle(row, on)} label="Select" />
                <div className="min-w-0 flex-1">{mobile(row)}</div>
              </>
            ) : (
              mobile(row)
            )}
          </motion.li>
        ))}
      </ul>
    </div>
  )
}
