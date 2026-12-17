import { useEffect, useMemo, useState } from 'react'
import { officialName } from '@/lib/whatsapp'
import { CalendarDays, Download, HandCoins, Plus } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { ChandhaAmount, ChandhaBulkActions, ChandhaStatusSelect, chandhaState } from '@/components/collections/ChandhaControls'
import { BulkBar } from '@/components/common/BulkBar'
import { DataTable, type Column } from '@/components/common/DataTable'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { Page } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { SearchBar } from '@/components/common/SearchBar'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Select } from '@/components/ui/select'
import { Avatar, Tabs } from '@/components/ui/misc'
import { ContactButtons } from '@/components/messages/ContactButtons'
import { chandhaTemplate, chandhaVars } from '@/lib/messageVars'
import { useFetch } from '@/hooks/useFetch'
import { fetchAllPages, useDebounced, usePagination } from '@/hooks/usePagination'
import { usePermissions } from '@/hooks/usePermissions'
import { ExportDialog, type ExportScope } from '@/components/common/ExportDialog'
import { CHANDHA_EXPORT_COLUMNS } from '@/lib/exportColumns'
import { collectionService } from '@/services/collectionService'
import type { Collection } from '@/types/collection'
import type { PaymentMode } from '@/types/user'
import { formatINR, PAYMENT_MODE_LABELS } from '@/utils/currency'
import { formatDate } from '@/utils/date'

type StatusTab = '' | 'received' | 'pending' | 'cancelled'

const STATUS_TABS: { value: StatusTab; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'received', label: 'Collected' },
  { value: 'pending', label: 'Pending' },
  { value: 'cancelled', label: 'Cancelled' },
]

export default function Chandha() {
  const [params, setParams] = useSearchParams()
  const raw = params.get('status') ?? ''
  // old links (?status=rejected / reversed) land on Cancelled
  const status: StatusTab = raw === 'rejected' || raw === 'reversed' ? 'cancelled' : (STATUS_TABS.some((t) => t.value === raw) ? raw : '') as StatusTab
  const [mode, setMode] = useState<PaymentMode | ''>('')
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const { page, setPage, pageSize, setPageSize } = usePagination(`${status}|${mode}|${q}`, 'collections')
  const { can } = usePermissions()
  const canEdit = can('collections.create')

  const { data, loading, error, refreshing, reload } = useFetch(
    () => collectionService.list({ status, payment_mode: mode, search: q, page, page_size: pageSize }),
    [status, mode, q, page, pageSize],
    { cacheKey: 'chandha' },
  )
  // Bulk selection: kept across pages, cleared when the filters change.
  const [selected, setSelected] = useState<Map<string, Collection>>(new Map())
  useEffect(() => setSelected(new Map()), [status, mode, q])
  async function selectAllMatching() {
    const all = await fetchAllPages((p, size) => collectionService.list({ status, payment_mode: mode, search: q, page: p, page_size: size }))
    setSelected(new Map(all.map((c) => [c.id, c])))
  }

  const [exporting, setExporting] = useState(false)
  const listAll = (st: StatusTab, m: PaymentMode | '', search: string) =>
    fetchAllPages((p, size) => collectionService.list({ status: st, payment_mode: m, search, page: p, page_size: size }))
  const filterLabel = [STATUS_TABS.find((t) => t.value === status)?.label, mode ? PAYMENT_MODE_LABELS[mode] : null, q ? `"${q}"` : null].filter(Boolean).join(', ')
  const exportScopes: ExportScope<Collection>[] = [
    ...(selected.size ? [{ value: 'selected', label: `Selected (${selected.size})`, hint: 'The rows you ticked', rows: async () => [...selected.values()] }] : []),
    ...(status || mode || q ? [{ value: 'filtered', label: `As shown now (${data?.total ?? 0})`, hint: filterLabel, rows: () => listAll(status, mode, q) }] : []),
    { value: 'all', label: 'All Chandha', hint: 'Every record this year, all statuses', rows: () => listAll('', '', '') },
    { value: 'pending', label: 'Pending only', hint: 'Still to collect', rows: () => listAll('pending', '', '') },
  ]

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
    {
      key: 'contact',
      header: 'Contact',
      cell: (c) =>
        c.donor?.phone ? (
          <ContactButtons phone={c.donor.phone} name={officialName(c.donor)} vars={chandhaVars(c)} template={chandhaTemplate(c)} size="sm" />
        ) : (
          <span className="text-xs text-muted-foreground">No phone</span>
        ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (c) => (canEdit ? <ChandhaStatusSelect c={c} /> : <StatusBadge status={chandhaState(c.status)} />),
    },
    {
      key: 'amount',
      header: 'Amount',
      align: 'right',
      cell: (c) => (canEdit && chandhaState(c.status) !== 'cancelled' ? <ChandhaAmount c={c} /> : <span className="font-semibold tabular">{formatINR(c.amount_paise)}</span>),
    },
  ]

  return (
    <Page>
      <PageHeader
        title="Chandha collections"
        description="Change a status or click an amount to correct it. Collected Chandha is added to the balance with a receipt."
        actions={
          <>
            <Button variant="outline" onClick={() => setExporting(true)}>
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
          <SearchBar value={search} onChange={setSearch} placeholder="Search name, phone, amount or CH-…" />
          <Select
            value={mode}
            onValueChange={(v) => setMode(v as PaymentMode | '')}
            className="w-36"
            aria-label="Payment mode"
            options={[{ value: '', label: 'All modes' }, ...Object.entries(PAYMENT_MODE_LABELS).map(([v, l]) => ({ value: v, label: l }))]}
          />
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
        {canEdit && (
          <BulkBar selected={selected} onChange={setSelected} pageRows={data?.items ?? []} pageBusy={loading || refreshing} totalMatching={data?.total ?? 0} onSelectAllMatching={selectAllMatching}>
            <ChandhaBulkActions rows={[...selected.values()]} onDone={() => setSelected(new Map())} />
          </BulkBar>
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
            selection={canEdit ? { selected, onChange: setSelected } : undefined}
            mobile={(c) => (
              // Phone card: name / status + amount / date + call & WhatsApp
              <div className="min-w-0 space-y-2">
                <div className="flex items-center gap-2.5">
                  <Avatar name={c.donor?.full_name} className="h-8 w-8 text-xs" />
                  <p className="min-w-0 break-words font-semibold leading-snug">{c.donor?.full_name}</p>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <StatusBadge status={chandhaState(c.status)} />
                  <p className="text-lg font-bold tabular">{formatINR(c.amount_paise)}</p>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                    <CalendarDays className="h-4 w-4" />
                    {formatDate(c.collected_on)}
                  </span>
                  <ContactButtons phone={c.donor?.phone} name={officialName(c.donor)} vars={chandhaVars(c)} template={chandhaTemplate(c)} size="sm" />
                </div>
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

      <ExportDialog
        open={exporting}
        onOpenChange={setExporting}
        storageKey="chandha"
        title="Chandha collections"
        fileName="chandha"
        filterLabel={filterLabel}
        columns={CHANDHA_EXPORT_COLUMNS}
        scopes={exportScopes}
      />
    </Page>
  )
}
