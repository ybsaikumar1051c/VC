import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { History, MapPin, Pencil, Phone, Plus, UsersRound } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { SearchBar } from '@/components/common/SearchBar'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input, Select, Textarea } from '@/components/ui/input'
import { Avatar, Field, Tabs } from '@/components/ui/misc'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { useDebounced, usePagination } from '@/hooks/usePagination'
import { usePermissions } from '@/hooks/usePermissions'
import { errorMessage } from '@/services/api'
import { donorService, type DonorGiven, type DonorSort } from '@/services/donorService'
import type { Donor } from '@/types/collection'
import { formatINR } from '@/utils/currency'
import { formatDate } from '@/utils/date'

const schema = z.object({
  full_name: z.string().trim().min(1, 'Name is required').max(120),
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
  const [viewing, setViewing] = useState<string | null>(null)
  const { data, loading, error, reload } = useFetch(
    () => donorService.list({ search: q, given: given || undefined, sort, page, page_size: pageSize }),
    [q, given, sort, page, pageSize],
  )

  return (
    <Page>
      <PageHeader
        title="Donors"
        description="Everyone on this festival's donor list. Donors carried over from last year show what they gave then."
        actions={
          (can('donors.manage') || can('collections.create')) && (
            <Button onClick={() => setEditing('new')}>
              <Plus /> Add donor
            </Button>
          )
        }
      />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs id="donor-given" value={given} onChange={(v) => setParam('given', v)} options={GIVEN_TABS} />
        <div className="flex gap-2">
          <SearchBar value={search} onChange={setSearch} placeholder="Search name, phone or area" />
          <Select value={sort} onChange={(e) => setParam('sort', e.target.value, 'name')} className="w-44" aria-label="Sort donors">
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </Select>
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
              <motion.button
                key={d.id}
                variants={riseIn}
                whileHover={{ y: -3 }}
                onClick={() => setViewing(d.id)}
                className="group flex items-center gap-3 rounded-2xl border bg-card p-4 text-left shadow-soft transition-shadow hover:shadow-lift"
              >
                <Avatar name={d.full_name} className="h-11 w-11" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{d.full_name}</p>
                  <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                    {d.area && <MapPin className="h-3 w-3 shrink-0" />}
                    {d.area ?? d.phone ?? 'No details'}
                  </p>
                </div>
                <div className="text-right">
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
                  {d.previous_total_paise != null && (
                    <p className="mt-0.5 flex items-center justify-end gap-1 text-[11px] text-muted-foreground tabular" title="Received from this donor last year">
                      <History className="h-3 w-3" aria-hidden /> Last year {formatINR(d.previous_total_paise)}
                    </p>
                  )}
                </div>
              </motion.button>
            ))}
          </motion.div>
          <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={setPageSize} />
        </>
      )}

      <DonorFormDialog donor={editing} onClose={() => setEditing(null)} />
      <DonorDetailDialog
        donorId={viewing}
        onClose={() => setViewing(null)}
        onEdit={(d) => {
          setViewing(null)
          setEditing(d)
        }}
        canEdit={can('donors.manage')}
      />
    </Page>
  )
}

function DonorFormDialog({ donor, onClose }: { donor: Donor | 'new' | null; onClose: () => void }) {
  const isNew = donor === 'new'
  const { register, handleSubmit, reset, formState } = useForm<Values>({ resolver: zodResolver(schema) })

  useEffect(() => {
    if (donor)
      reset(
        isNew
          ? { full_name: '', phone: '', email: '', area: '', address: '', notes: '' }
          : { full_name: donor.full_name, phone: donor.phone ?? '', email: donor.email ?? '', area: donor.area ?? '', address: donor.address ?? '', notes: donor.notes ?? '' },
      )
  }, [donor, isNew, reset])

  const onSubmit = handleSubmit(async (v) => {
    const body = { full_name: v.full_name, phone: v.phone || null, email: v.email || null, area: v.area || null, address: v.address || null, notes: v.notes || null }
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

function DonorDetailDialog({ donorId, onClose, onEdit, canEdit }: { donorId: string | null; onClose: () => void; onEdit: (d: Donor) => void; canEdit: boolean }) {
  const { data: d, loading } = useFetch(() => donorService.get(donorId!), [donorId], { enabled: !!donorId })
  return (
    <Dialog open={!!donorId} onOpenChange={(o) => !o && onClose()} title={d?.full_name ?? 'Donor'} description={d ? `Received this year ${formatINR(d.total_paise ?? 0)}${d.previous_total_paise != null ? ` · last year ${formatINR(d.previous_total_paise)}` : d.carried_over ? ' · gave nothing last year' : ''}` : undefined}>
      {loading || !d ? (
        <div className="py-10 text-center text-sm text-muted-foreground">Loading…</div>
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-2 text-sm">
            {d.phone && (
              <a href={`tel:${d.phone}`} className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 hover:bg-accent">
                <Phone className="h-3.5 w-3.5" /> {d.phone}
              </a>
            )}
            {d.area && (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1">
                <MapPin className="h-3.5 w-3.5" /> {d.area}
              </span>
            )}
            {canEdit && (
              <button onClick={() => onEdit(d)} className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-medium hover:bg-accent">
                <Pencil className="h-3.5 w-3.5" /> Edit
              </button>
            )}
          </div>
          <div>
            <p className="mb-2 text-sm font-semibold">Contribution history</p>
            {d.collections?.length ? (
              <ul className="divide-y rounded-xl border">
                {d.collections.map((c) => (
                  <li key={c.id}>
                    <Link to={`/collections/${c.id}`} onClick={onClose} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm hover:bg-accent/40">
                      <span>
                        <span className="font-medium">{formatDate(c.collected_on)}</span>
                        <span className="ml-2">
                          <StatusBadge status={c.status} />
                        </span>
                      </span>
                      <span className="font-semibold tabular">{formatINR(c.amount_paise)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-muted-foreground">No collections yet.</p>
            )}
          </div>
        </div>
      )}
    </Dialog>
  )
}
