import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, FilePlus2, FileX2, PencilLine, ScrollText } from 'lucide-react'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { TableSkeleton } from '@/components/common/Loader'
import { Page } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { Card } from '@/components/ui/card'
import { Select } from '@/components/ui/select'
import { Avatar } from '@/components/ui/misc'
import { useFetch } from '@/hooks/useFetch'
import { usePagination } from '@/hooks/usePagination'
import { cn } from '@/lib/utils'
import { memberService } from '@/services/memberService'
import type { AuditLog } from '@/types/user'
import { formatDateTime, timeAgo } from '@/utils/date'

const TABLES: Record<string, string> = {
  collections: 'Chandha',
  donors: 'Donors',
  auctions: 'Auctions',
  auction_bids: 'Bids',
  expenses: 'Expenses',
  expense_categories: 'Categories',
  transactions: 'Ledger',
  receipts: 'Receipts',
  approvals: 'Approvals',
  file_attachments: 'Attachments',
  festival_members: 'Members',
  festivals: 'Festival',
  roles: 'Roles',
}

const ACTION_STYLE = {
  INSERT: { icon: FilePlus2, label: 'created', cls: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' },
  UPDATE: { icon: PencilLine, label: 'updated', cls: 'bg-sky-500/10 text-sky-600 dark:text-sky-400' },
  DELETE: { icon: FileX2, label: 'deleted', cls: 'bg-rose-500/10 text-rose-600 dark:text-rose-400' },
} as const

const HIDDEN_FIELDS = new Set(['updated_at'])

export default function AuditLogs() {
  const [table, setTable] = useState('')
  const [action, setAction] = useState('')
  const { page, setPage, pageSize, setPageSize } = usePagination(`${table}|${action}`, 'audit', 50)
  const { data, loading, error, reload } = useFetch(
    () => memberService.auditLogs({ table_name: table || undefined, action: action || undefined, page, page_size: pageSize }),
    [table, action, page, pageSize],
  )

  return (
    <Page>
      <PageHeader title="Audit log" description="Every change to festival records, captured by the database itself. Entries cannot be edited or deleted." />
      <div className="flex flex-wrap gap-2">
        <Select
          value={table}
          onValueChange={setTable}
          className="w-44"
          aria-label="Record type"
          options={[{ value: '', label: 'All records' }, ...Object.entries(TABLES).map(([k, v]) => ({ value: k, label: v }))]}
        />
        <Select
          value={action}
          onValueChange={setAction}
          className="w-36"
          aria-label="Action"
          options={[
            { value: '', label: 'All actions' },
            { value: 'INSERT', label: 'Created' },
            { value: 'UPDATE', label: 'Updated' },
            { value: 'DELETE', label: 'Deleted' },
          ]}
        />
      </div>

      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <TableSkeleton />
      ) : !data?.items.length ? (
        <EmptyState icon={ScrollText} title="No audit entries" description="Changes will appear here as soon as anyone records something." />
      ) : (
        <Card className="overflow-hidden">
          <ul>
            {data.items.map((log, i) => (
              <LogRow key={log.id} log={log} index={i} />
            ))}
          </ul>
          <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={setPageSize} />
        </Card>
      )}
    </Page>
  )
}

function LogRow({ log, index }: { log: AuditLog; index: number }) {
  const [open, setOpen] = useState(false)
  const style = ACTION_STYLE[log.action]
  const fields = (log.action === 'UPDATE' ? log.changed_fields ?? [] : Object.keys(log.new_data ?? log.old_data ?? {})).filter((f) => !HIDDEN_FIELDS.has(f))
  const summary = describe(log)

  return (
    <motion.li initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(index, 12) * 0.025 }} className="border-b last:border-0">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-3 p-4 text-left transition-colors hover:bg-muted/30" aria-expanded={open}>
        <div className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', style.cls)}>
          <style.icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm">
            <span className="font-semibold">{log.actor?.full_name ?? 'System'}</span> {style.label} <span className="font-medium">{TABLES[log.table_name] ?? log.table_name}</span>
            {summary && <span className="text-muted-foreground"> · {summary}</span>}
          </p>
          <p className="text-xs text-muted-foreground" title={formatDateTime(log.created_at)}>
            {timeAgo(log.created_at)}
            {log.action === 'UPDATE' && fields.length > 0 && ` · ${fields.join(', ')}`}
          </p>
        </div>
        <Avatar name={log.actor?.full_name ?? 'System'} className="hidden h-7 w-7 sm:flex" />
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="px-4 pb-4">
              <div className="overflow-x-auto rounded-xl border bg-muted/20">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground">
                      <th className="px-3 py-2 font-semibold">Field</th>
                      {log.action !== 'INSERT' && <th className="px-3 py-2 font-semibold">Before</th>}
                      {log.action !== 'DELETE' && <th className="px-3 py-2 font-semibold">After</th>}
                    </tr>
                  </thead>
                  <tbody className="font-mono">
                    {fields.map((f) => (
                      <tr key={f} className="border-b last:border-0">
                        <td className="px-3 py-1.5 font-sans font-medium">{f}</td>
                        {log.action !== 'INSERT' && <td className="max-w-[240px] truncate px-3 py-1.5 text-rose-600 dark:text-rose-400">{show(log.old_data?.[f])}</td>}
                        {log.action !== 'DELETE' && <td className="max-w-[240px] truncate px-3 py-1.5 text-emerald-700 dark:text-emerald-400">{show(log.new_data?.[f])}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="mt-2 text-[11px] text-muted-foreground">
                {formatDateTime(log.created_at)} · record {log.record_id ?? '—'}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.li>
  )
}

function show(v: unknown): string {
  if (v === null || v === undefined) return '—'
  if (typeof v === 'object') return JSON.stringify(v)
  return String(v)
}

function describe(log: AuditLog): string {
  const d = log.new_data ?? log.old_data ?? {}
  const pick = (k: string) => (typeof d[k] === 'string' ? (d[k] as string) : null)
  if (log.action === 'UPDATE' && log.changed_fields?.includes('status') && log.new_data?.status) return `status → ${log.new_data.status}`
  return pick('reference') ?? pick('receipt_number') ?? pick('full_name') ?? pick('item_name') ?? pick('name') ?? pick('description') ?? ''
}
