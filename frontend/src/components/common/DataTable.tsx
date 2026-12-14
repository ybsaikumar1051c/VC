import type { ReactNode } from 'react'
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
}: {
  rows: T[] | undefined
  columns: Column<T>[]
  mobile: (row: T) => ReactNode
  rowHref?: (row: T) => string
  loading?: boolean
  empty?: ReactNode
  refreshing?: boolean
}) {
  const navigate = useNavigate()
  if (loading && !rows) return <TableSkeleton />
  if (!rows?.length) return <>{empty}</>

  return (
    <div className={cn('transition-opacity', refreshing && 'opacity-70')}>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-xs uppercase tracking-wide text-muted-foreground">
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
                  className={cn('border-b last:border-0 transition-colors', rowHref && 'cursor-pointer hover:bg-accent/40')}
                >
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
        {rows.map((row, i) => (
          <motion.li
            key={row.id}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0, transition: { delay: Math.min(i, 10) * 0.03 } }}
            onClick={rowHref ? () => navigate(rowHref(row)) : undefined}
            className={cn('px-4 py-3', rowHref && 'cursor-pointer active:bg-accent/50')}
          >
            {mobile(row)}
          </motion.li>
        ))}
      </ul>
    </div>
  )
}
