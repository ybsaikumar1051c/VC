import { useMemo, useState } from 'react'
import { Check, Download, HandCoins, Plus, X } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { celebrate } from '@/components/common/Celebration'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { DataTable, type Column } from '@/components/common/DataTable'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { Page } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { SearchBar } from '@/components/common/SearchBar'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Select } from '@/components/ui/input'
import { Avatar, Tabs } from '@/components/ui/misc'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { fetchAllPages, useDebounced, usePagination } from '@/hooks/usePagination'
import { usePermissions } from '@/hooks/usePermissions'
import { downloadCSV, rupees } from '@/lib/csv'
import { errorMessage } from '@/services/api'
import { collectionService } from '@/services/collectionService'
import type { Collection, CollectionStatus } from '@/types/collection'
import type { PaymentMode } from '@/types/user'
import { formatINR, PAYMENT_MODE_LABELS } from '@/utils/currency'
import { formatDate } from '@/utils/date'

const STATUS_TABS: { value: CollectionStatus | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'pending', label: 'Pending' },
  { value: 'received', label: 'Received' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'reversed', label: 'Reversed' },
]

export default function Chandha() {
  const [params, setParams] = useSearchParams()
  const status = (params.get('status') ?? '') as CollectionStatus | ''
  const [mode, setMode] = useState<PaymentMode | ''>('')
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const { page, setPage, pageSize, setPageSize } = usePagination(`${status}|${mode}|${q}`, 'collections')
  const { can } = usePermissions()
  const [rejecting, setRejecting] = useState<Collection | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const { data, loading, error, refreshing, reload } = useFetch(
    () => collectionService.list({ status, payment_mode: mode, search: q, page, page_size: pageSize }),
    [status, mode, q, page, pageSize],
  )

  async function verify(c: Collection) {
    setBusyId(c.id)
    try {
      await collectionService.verify(c.id)
      toast.success(`${formatINR(c.amount_paise)} from ${c.donor?.full_name} confirmed`, { description: 'Credit posted to the ledger and receipt issued.' })
      celebrate()
      notifyDataChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusyId(null)
    }
  }

  async function exportCsv() {
    try {
      const all = { items: await fetchAllPages((p, size) => collectionService.list({ status, payment_mode: mode, search: q, page: p, page_size: size })) }
      downloadCSV(
        `chandha-${status || 'all'}.csv`,
        ['Date', 'Reference', 'Donor', 'Area', 'Amount (Rs)', 'Mode', 'Status', 'Collected by'],
        all.items.map((c) => [c.collected_on, c.reference, c.donor?.full_name, c.donor?.area, rupees(c.amount_paise), PAYMENT_MODE_LABELS[c.payment_mode], c.status, c.collector?.full_name]),
      )
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const pageTotal = useMemo(() => data?.items.reduce((s, c) => s + c.amount_paise, 0) ?? 0, [data])

  const columns: Column<Collection>[] = [
    {
      key: 'donor',
      header: 'Donor',
      cell: (c) => (
        <div className="flex items-center gap-3">
          <Avatar name={c.donor?.full_name} />
          <div className="min-w-0">
            <p className="truncate font-medium">{c.donor?.full_name}</p>
            <p className="text-xs text-muted-foreground">{c.donor?.area ?? c.reference}</p>
          </div>
        </div>
      ),
    },
    { key: 'date', header: 'Date', cell: (c) => <span className="text-muted-foreground">{formatDate(c.collected_on)}</span> },
    { key: 'mode', header: 'Mode', cell: (c) => PAYMENT_MODE_LABELS[c.payment_mode] },
    { key: 'status', header: 'Status', cell: (c) => <StatusBadge status={c.status} /> },
    { key: 'amount', header: 'Amount', align: 'right', cell: (c) => <span className="font-semibold tabular">{formatINR(c.amount_paise)}</span> },
    ...(can('collections.verify')
      ? [
          {
            key: 'actions',
            header: '',
            align: 'right' as const,
            cell: (c: Collection) =>
              c.status === 'pending' ? (
                <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                  <Button size="sm" variant="success" loading={busyId === c.id} onClick={() => verify(c)}>
                    <Check /> Verify
                  </Button>
                  <Button size="icon-sm" variant="ghost" onClick={() => setRejecting(c)} aria-label="Reject">
                    <X />
                  </Button>
                </div>
              ) : null,
          },
        ]
      : []),
  ]

  return (
    <Page>
      <PageHeader
        title="Chandha collections"
        description="Every donation starts as pending and reaches the ledger only after the treasurer verifies the money."
        actions={
          <>
            <Button variant="outline" onClick={exportCsv}>
              <Download /> Export
            </Button>
            {can('collections.create') && (
              <Button asChild>
                <Link to="/collections/new">
                  <Plus /> Record Chandha
                </Link>
              </Button>
            )}
          </>
        }
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs
          id="collection-status"
          value={status}
          onChange={(v) => setParams(v ? { status: v } : {})}
          options={STATUS_TABS}
        />
        <div className="flex gap-2">
          <SearchBar value={search} onChange={setSearch} placeholder="Search donor or CH- reference" />
          <Select value={mode} onChange={(e) => setMode(e.target.value as PaymentMode | '')} className="w-36" aria-label="Payment mode">
            <option value="">All modes</option>
            {Object.entries(PAYMENT_MODE_LABELS).map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        </div>
      </div>

      <Card className="overflow-hidden">
        {data && data.total > 0 && (
          <div className="flex items-center justify-between border-b bg-muted/30 px-4 py-2.5 text-sm">
            <span className="text-muted-foreground">
              {data.total} record{data.total === 1 ? '' : 's'}
            </span>
            <span className="text-muted-foreground">
              This page: <span className="font-semibold text-foreground tabular">{formatINR(pageTotal)}</span>
            </span>
          </div>
        )}
        {error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <DataTable
            rows={data?.items}
            loading={loading}
            refreshing={refreshing}
            columns={columns}
            rowHref={(c) => `/collections/${c.id}`}
            mobile={(c) => (
              <div className="flex items-center gap-3">
                <Avatar name={c.donor?.full_name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{c.donor?.full_name}</p>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                    <StatusBadge status={c.status} /> {formatDate(c.collected_on)}
                  </div>
                </div>
                <p className="font-semibold tabular">{formatINR(c.amount_paise)}</p>
              </div>
            )}
            empty={
              <EmptyState
                icon={HandCoins}
                title={q || status ? 'No matching collections' : 'No Chandha recorded yet'}
                description={q || status ? 'Try a different filter or search.' : 'Start by recording the first donation.'}
                action={
                  can('collections.create') && !q ? (
                    <Button asChild>
                      <Link to="/collections/new">
                        <Plus /> Record Chandha
                      </Link>
                    </Button>
                  ) : undefined
                }
              />
            }
          />
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={setPageSize} />}
      </Card>

      <ConfirmDialog
        open={!!rejecting}
        onOpenChange={(o) => !o && setRejecting(null)}
        title="Reject this collection?"
        description={rejecting ? `${formatINR(rejecting.amount_paise)} from ${rejecting.donor?.full_name}. Nothing is posted to the ledger.` : undefined}
        confirmLabel="Reject"
        variant="destructive"
        reasonLabel="Reason"
        reasonPlaceholder="e.g. Duplicate entry, money not received"
        onConfirm={async (reason) => {
          try {
            await collectionService.reject(rejecting!.id, reason)
            toast.success('Collection rejected')
            notifyDataChanged()
          } catch (e) {
            toast.error(errorMessage(e))
            throw e
          }
        }}
      />
    </Page>
  )
}
