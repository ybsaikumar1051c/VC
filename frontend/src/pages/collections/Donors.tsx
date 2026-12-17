import { useEffect, useState } from 'react'
import { officialName } from '@/lib/whatsapp'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { Download, FileSpreadsheet, History, MapPin, Plus, UsersRound } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { SearchBar } from '@/components/common/SearchBar'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Avatar, Field, Tabs } from '@/components/ui/misc'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { fetchAllPages, useDebounced, usePagination } from '@/hooks/usePagination'
import { ExportDialog, type ExportScope } from '@/components/common/ExportDialog'
import { DONOR_EXPORT_COLUMNS } from '@/lib/exportColumns'
import { usePermissions } from '@/hooks/usePermissions'
import { errorMessage } from '@/services/api'
import { donorService, type DonorGiven, type DonorSort } from '@/services/donorService'
import type { Donor } from '@/types/collection'
import { formatINR } from '@/utils/currency'
import { ContactButtons } from '@/components/messages/ContactButtons'


const schema = z.object({
  full_name: z.string().trim().min(1, 'Name is required').max(120),
  official_name: z.string().trim().max(150),
  phone: z.string().trim().regex(/^([0-9+ -]{6,20})?$/, 'Enter a valid phone number'),
  email: z.string().trim().email('Enter a valid email').or(z.literal('')),
  area: z.string().trim().max(80),
  address: z.string().trim().max(300),
  notes: z.string().trim().max(500),
})
type Values = z.infer<typeof schema>

const GIVEN_TABS: { value: DonorGiven | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'yes', label: 'Given this year' },
  { value: 'no', label: 'Not given yet' },
]
const SORTS: { value: DonorSort; label: string }[] = [
  { value: 'name', label: 'Name A–Z' },
  { value: 'this_year', label: 'Highest this year' },
  { value: 'last_year', label: 'Highest last year' },
  { value: 'recent', label: 'Most recent gift' },
]

export default function Donors() {
  const [params, setParams] = useSearchParams()
  const given = (params.get('given') ?? '') as DonorGiven | ''
  const sort = (SORTS.some((s) => s.value === params.get('sort')) ? params.get('sort') : 'name') as DonorSort
  const setParam = (key: string, value: string, fallback = '') => {
    const next = new URLSearchParams(params)
    if (value && value !== fallback) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const { page, setPage, pageSize, setPageSize } = usePagination(`${q}|${given}|${sort}`, 'donors', 20)
  const { can } = usePermissions()
  const [editing, setEditing] = useState<Donor | 'new' | null>(null)
  const { data, loading, error, reload } = useFetch(
    () => donorService.list({ search: q, given: given || undefined, sort, page, page_size: pageSize }),
    [q, given, sort, page, pageSize],
    { cacheKey: 'donors' },
  )

  const [exporting, setExporting] = useState(false)
  const listAll = (g: DonorGiven | '', search: string) =>
    fetchAllPages((p, size) => donorService.list({ search, given: g || undefined, sort, page: p, page_size: size }))
  const filterLabel = [GIVEN_TABS.find((t) => t.value === given)?.label, q ? `"${q}"` : null].filter(Boolean).join(', ')
  const exportScopes: ExportScope<Donor>[] = [
    ...(given || q ? [{ value: 'filtered', label: `As shown now (${data?.total ?? 0})`, hint: filterLabel, rows: () => listAll(given, q) }] : []),
    { value: 'all', label: 'All donors', hint: 'Everyone on the donor list', rows: () => listAll('', '') },
    { value: 'not-given', label: 'Not given yet', hint: 'To visit, with room to write the amount', rows: () => listAll('no', '') },
    { value: 'given', label: 'Given this year', rows: () => listAll('yes', '') },
  ]

  return (
    <Page>
      <PageHeader
        title="Donors"
        description="Everyone on this festival's donor list. Open a donor to see every year: Chandha, laddu wins and sponsorships."
        actions={
          <>
            <Button variant="outline" onClick={() => setExporting(true)}>
              <Download /> Export
            </Button>
            {can('settings.manage') && (
              <Button asChild variant="outline">
                <Link to="/import">
                  <FileSpreadsheet /> Import from Excel
                </Link>
              </Button>
            )}
            {(can('donors.manage') || can('collections.create')) && (
              <Button onClick={() => setEditing('new')}>
                <Plus /> Add donor
              </Button>
            )}
          </>
        }
      />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs id="donor-given" value={given} onChange={(v) => setParam('given', v)} options={GIVEN_TABS} />
        <div className="flex gap-2">
          <SearchBar value={search} onChange={setSearch} placeholder="Search name, phone or area" />
          <Select
            value={sort}
            onValueChange={(v) => setParam('sort', v, 'name')}
            className="w-44"
            aria-label="Sort donors"
            align="end"
            options={SORTS.map((s) => ({ value: s.value, label: s.label }))}
          />
        </div>
      </div>

      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <CardsSkeleton count={8} />
      ) : !data?.items.length ? (
        <EmptyState
          icon={UsersRound}
          title={q ? 'No donors match your search' : given === 'no' ? 'Everyone on the list has given' : given === 'yes' ? 'Nobody has given yet this year' : 'No donors yet'}
          description={given ? 'Switch to “All” to see the full donor list.' : 'Donors are also added automatically when you record Chandha.'}
        />
      ) : (
        <>
          <motion.div key={`${q}-${given}-${sort}-${page}`} variants={stagger} initial="hidden" animate="show" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {data.items.map((d) => (
              <motion.div
                key={d.id}
                variants={riseIn}
                whileHover={{ y: -3 }}
                className="group flex items-center gap-2 rounded-2xl border bg-card p-4 shadow-soft transition-shadow hover:shadow-lift"
              >
                <Link to={`/donors/${d.id}`} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                <Avatar name={d.full_name} className="h-11 w-11" />
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 break-words font-semibold leading-snug">{d.full_name}</p>
                  {d.official_name?.trim() && d.official_name.trim() !== d.full_name && (
                    <p className="truncate text-xs text-foreground/70" title="Official name: used on receipts and WhatsApp messages">{d.official_name}</p>
                  )}
                  <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                    {d.area && <MapPin className="h-3 w-3 shrink-0" />}
                    <span className="truncate">{d.area ?? d.phone ?? 'No details'}</span>
                  </p>
                  {d.previous_total_paise != null && (
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground tabular" title="Received from this donor last year">
                      <History className="h-3 w-3 shrink-0" aria-hidden /> Last year {formatINR(d.previous_total_paise)}
                    </p>
                  )}
                </div>
                <div className="shrink-0 text-right">
                  {d.has_given === false ? (
                    <p className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">Not given yet</p>
                  ) : (
                    <>
                      <p className="font-bold tabular">{formatINR(d.total_paise ?? 0)}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {d.collection_count ?? 0} gift{d.collection_count === 1 ? '' : 's'}
                      </p>
                    </>
                  )}
                </div>
                </Link>
                <ContactButtons
                  phone={d.phone}
                  name={officialName(d)}
                  vars={{ amount: d.total_paise ? formatINR(d.total_paise) : '' }}
                  template={d.has_given ? 'thank_you' : 'festival'}
                  size="sm"
                  className="flex-col sm:flex-row"
                />
              </motion.div>
            ))}
          </motion.div>
          <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={setPageSize} />
        </>
      )}

      <DonorFormDialog donor={editing} onClose={() => setEditing(null)} />
      <ExportDialog
        open={exporting}
        onOpenChange={setExporting}
        storageKey="donors"
        title="Donors"
        fileName="donors"
        filterLabel={filterLabel}
        columns={DONOR_EXPORT_COLUMNS}
        scopes={exportScopes}
      />
    </Page>
  )
}

export function DonorFormDialog({ donor, onClose }: { donor: Donor | 'new' | null; onClose: () => void }) {
  const isNew = donor === 'new'
  const { register, handleSubmit, reset, formState } = useForm<Values>({ resolver: zodResolver(schema) })

  useEffect(() => {
    if (donor)
      reset(
        isNew
          ? { full_name: '', official_name: '', phone: '', email: '', area: '', address: '', notes: '' }
          : { full_name: donor.full_name, official_name: donor.official_name ?? '', phone: donor.phone ?? '', email: donor.email ?? '', area: donor.area ?? '', address: donor.address ?? '', notes: donor.notes ?? '' },
      )
  }, [donor, isNew, reset])

  const onSubmit = handleSubmit(async (v) => {
    const body = { full_name: v.full_name, official_name: v.official_name || null, phone: v.phone || null, email: v.email || null, area: v.area || null, address: v.address || null, notes: v.notes || null }
    try {
      if (isNew) await donorService.create(body)
      else await donorService.update((donor as Donor).id, body)
      toast.success(isNew ? 'Donor added' : 'Donor updated')
      notifyDataChanged()
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  })

  return (
    <Dialog
      open={!!donor}
      onOpenChange={(o) => !o && onClose()}
      title={isNew ? 'Add donor' : 'Edit donor'}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onSubmit} loading={formState.isSubmitting}>
            Save
          </Button>
        </>
      }
    >
      <form onSubmit={onSubmit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Full name" required error={formState.errors.full_name?.message} className="sm:col-span-2">
          <Input autoFocus {...register('full_name')} aria-invalid={!!formState.errors.full_name} />
        </Field>
        <Field
          label="Official name"
          hint="Full name with surname, as on receipts and WhatsApp messages, e.g. Yerram Bhaskar Reddy. Leave empty to use the name above."
          error={formState.errors.official_name?.message}
          className="sm:col-span-2"
        >
          <Input {...register('official_name')} placeholder="Surname + first name" />
        </Field>
        <Field label="Phone" error={formState.errors.phone?.message}>
          <Input inputMode="tel" {...register('phone')} />
        </Field>
        <Field label="Email" error={formState.errors.email?.message}>
          <Input type="email" {...register('email')} />
        </Field>
        <Field label="Area / street">
          <Input {...register('area')} />
        </Field>
        <Field label="Address">
          <Input {...register('address')} />
        </Field>
        <Field label="Notes" className="sm:col-span-2">
          <Textarea {...register('notes')} />
        </Field>
      </form>
    </Dialog>
  )
}
