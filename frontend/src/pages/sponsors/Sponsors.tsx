import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { Ban, CheckCircle2, Gift, HandCoins, Handshake, History, Pencil, Plus, RotateCcw, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
import { toast } from 'sonner'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { AnimatedAmount, AnimatedCount, Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { AmountInput } from '@/components/forms/AmountInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Avatar, Field, Tabs } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { cn } from '@/lib/utils'
import { DonorPicker } from '@/pages/collections/DonorPicker'
import { errorMessage } from '@/services/api'
import { sponsorService } from '@/services/eventService'
import type { Donor } from '@/types/collection'
import type { SponsorStatus, Sponsorship } from '@/types/event'
import { formatINR } from '@/utils/currency'

const TABS: { value: SponsorStatus | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'pledged', label: 'To confirm' },
  { value: 'fulfilled', label: 'Fulfilled' },
  { value: 'cancelled', label: 'Cancelled' },
]

export default function Sponsors() {
  const { festival, can } = useAuth()
  const canManage = can('donors.manage')
  const canRecord = can('collections.create')
  const [tab, setTab] = useState<SponsorStatus | ''>('')
  const [editing, setEditing] = useState<Sponsorship | 'new' | null>(null)
  const { data: all, loading, error, reload } = useFetch(() => sponsorService.list(), [festival?.id], { enabled: !!festival })
  const rows = (all ?? []).filter((s) => (tab ? s.status === tab : true))
  const active = (all ?? []).filter((s) => s.status !== 'cancelled')
  const value = active.reduce((sum, s) => sum + (s.value_paise ?? 0), 0)
  const fulfilled = active.filter((s) => s.status === 'fulfilled').length
  const pledged = active.filter((s) => s.status === 'pledged').length

  async function setStatus(s: Sponsorship, status: SponsorStatus) {
    try {
      await sponsorService.update(s.id, { status })
      toast.success(status === 'fulfilled' ? `${s.sponsor_name} — ${s.item} fulfilled 🙏` : status === 'cancelled' ? 'Sponsorship cancelled' : 'Back to “to confirm”', {
        description: status === 'fulfilled' && s.kind === 'cash' ? 'Record the money as Chandha so it reaches the ledger.' : undefined,
      })
      notifyDataChanged()
      reload()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Page>
      <PageHeader
        title="Sponsors"
        description="Who sponsors what this year: the idol, prasadam, lighting and more. Last year's sponsors are carried over as “to confirm” when you start a new year."
        actions={
          canManage && (
            <Button onClick={() => setEditing('new')}>
              <Plus /> Add sponsor
            </Button>
          )
        }
      />

      <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile icon={Handshake} label="Sponsors" value={<AnimatedCount value={active.length} />} />
        <Tile icon={CheckCircle2} label="Fulfilled" value={<AnimatedCount value={fulfilled} />} />
        <Tile icon={History} label="To confirm" value={<AnimatedCount value={pledged} />} />
        <Tile icon={Gift} label="Total value" value={<AnimatedAmount paise={value} compact />} hint="Estimated, not in the ledger" />
      </motion.div>

      <Tabs id="sponsor-tab" value={tab} onChange={setTab} options={TABS.map((t) => ({ ...t, count: all ? (t.value ? all.filter((s) => s.status === t.value).length : all.length) : undefined }))} />

      {error && !all ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !all ? (
        <CardsSkeleton count={6} />
      ) : !rows.length ? (
        <Card>
          <EmptyState
            icon={Handshake}
            title={tab ? 'No sponsors here' : 'No sponsors yet'}
            description={tab ? 'Switch to “All” to see every sponsor.' : 'Record who is sponsoring the idol, annadanam, lighting or flowers, so the committee can thank and remind them.'}
            action={
              canManage && !tab && (
                <Button onClick={() => setEditing('new')}>
                  <Plus /> Add a sponsor
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <motion.div key={tab} variants={stagger} initial="hidden" animate="show" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((s) => (
            <motion.div key={s.id} variants={riseIn} whileHover={{ y: -3 }}>
              <Card className={cn('h-full transition-shadow hover:shadow-lift', s.status === 'cancelled' && 'opacity-70')}>
                <CardContent className="flex h-full flex-col gap-3 p-4">
                  <div className="flex items-start gap-3">
                    <Avatar name={s.sponsor_name} className="h-11 w-11" />
                    <div className="min-w-0 flex-1">
                      {s.donor ? (
                        <Link to={`/donors/${s.donor.id}`} className="block truncate font-semibold hover:text-primary hover:underline">
                          {s.sponsor_name}
                        </Link>
                      ) : (
                        <p className="truncate font-semibold">{s.sponsor_name}</p>
                      )}
                      <p className="truncate text-sm text-muted-foreground">{s.item}</p>
                    </div>
                    <StatusBadge status={s.status} />
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <Badge variant="muted">
                      {s.kind === 'cash' ? <Wallet /> : <Gift />} {s.kind === 'cash' ? 'Cash' : 'In kind'}
                    </Badge>
                    {s.value_paise != null && <span className="font-semibold tabular">{formatINR(s.value_paise)}</span>}
                    {s.carried_from && <span className="text-muted-foreground">Sponsored last year too</span>}
                  </div>
                  {s.notes && <p className="text-sm text-muted-foreground">{s.notes}</p>}
                  {canManage && (
                    <div className="mt-auto flex flex-wrap gap-2 border-t pt-3">
                      {s.status === 'pledged' && (
                        <Button size="sm" onClick={() => setStatus(s, 'fulfilled')}>
                          <CheckCircle2 /> Mark fulfilled
                        </Button>
                      )}
                      {s.kind === 'cash' && s.status === 'fulfilled' && canRecord && (
                        <Button size="sm" variant="outline" asChild>
                          <Link to={`/collections/new?${new URLSearchParams({ ...(s.donor_id && { donor: s.donor_id }), ...(s.value_paise && { amount: String(s.value_paise) }) })}`}>
                            <HandCoins /> Record as Chandha
                          </Link>
                        </Button>
                      )}
                      <Button size="sm" variant="ghost" onClick={() => setEditing(s)} aria-label={`Edit ${s.sponsor_name}`}>
                        <Pencil />
                      </Button>
                      {s.status !== 'cancelled' ? (
                        <Button size="sm" variant="ghost" onClick={() => setStatus(s, 'cancelled')} aria-label="Cancel sponsorship">
                          <Ban />
                        </Button>
                      ) : (
                        <Button size="sm" variant="ghost" onClick={() => setStatus(s, 'pledged')}>
                          <RotateCcw /> Restore
                        </Button>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </motion.div>
      )}

      <SponsorDialog sponsor={editing} onClose={() => setEditing(null)} onSaved={reload} />
    </Page>
  )
}

function Tile({ icon: Icon, label, value, hint }: { icon: typeof Gift; label: string; value: React.ReactNode; hint?: string }) {
  return (
    <motion.div variants={riseIn}>
      <Card className="h-full">
        <CardContent className="flex items-center gap-3 p-4">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Icon className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-xl font-bold tabular">{value}</p>
            {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  )
}

const schema = z.object({
  donor: z.custom<Donor | null>().nullable(),
  sponsor_name: z.string().trim().min(1, 'Who is sponsoring?').max(120),
  sponsor_phone: z.string().trim().regex(/^([0-9+ -]{6,20})?$/, 'Enter a valid phone number'),
  item: z.string().trim().min(2, 'What are they sponsoring?').max(120),
  kind: z.enum(['cash', 'in_kind']),
  value_paise: z.number().int().min(0).nullable(),
  status: z.enum(['pledged', 'fulfilled', 'cancelled']),
  notes: z.string().trim().max(500),
})
type Values = z.infer<typeof schema>

const ITEM_IDEAS = ['Ganesh idol', 'Annadanam', 'Lighting & sound', 'Flowers & garlands', 'Pandal', 'Prasadam', 'Procession band', 'Laddu']

function SponsorDialog({ sponsor, onClose, onSaved }: { sponsor: Sponsorship | 'new' | null; onClose: () => void; onSaved: () => void }) {
  const isNew = sponsor === 'new'
  const form = useForm<Values>({ resolver: zodResolver(schema) })
  const { errors, isSubmitting } = form.formState
  const donor = form.watch('donor')

  useEffect(() => {
    if (!sponsor) return
    form.reset(
      isNew
        ? { donor: null, sponsor_name: '', sponsor_phone: '', item: '', kind: 'in_kind', value_paise: null, status: 'pledged', notes: '' }
        : {
            donor: sponsor.donor ? ({ ...sponsor.donor, festival_id: sponsor.festival_id } as Donor) : null,
            sponsor_name: sponsor.sponsor_name,
            sponsor_phone: sponsor.sponsor_phone ?? '',
            item: sponsor.item,
            kind: sponsor.kind,
            value_paise: sponsor.value_paise,
            status: sponsor.status,
            notes: sponsor.notes ?? '',
          },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sponsor])

  const submit = form.handleSubmit(async (v) => {
    const body = {
      donor_id: v.donor?.id ?? null,
      sponsor_name: v.sponsor_name,
      sponsor_phone: v.sponsor_phone || null,
      item: v.item,
      kind: v.kind,
      value_paise: v.value_paise,
      status: v.status,
      notes: v.notes || null,
    }
    try {
      if (isNew) await sponsorService.create(body)
      else await sponsorService.update((sponsor as Sponsorship).id, body)
      toast.success(isNew ? `${v.sponsor_name} added as a sponsor` : 'Sponsor updated')
      notifyDataChanged()
      onSaved()
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  })

  return (
    <Dialog
      open={!!sponsor}
      onOpenChange={(o) => !o && onClose()}
      title={isNew ? 'Add sponsor' : 'Edit sponsor'}
      description="Sponsorships are records, not ledger entries. If a sponsor gives cash, also record it as Chandha."
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={submit} loading={isSubmitting}>
            Save
          </Button>
        </>
      }
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2" noValidate>
        <Field label="Donor (optional)" hint="Pick from the donor list to show this on their profile" className="sm:col-span-2">
          <Controller
            control={form.control}
            name="donor"
            render={({ field }) => (
              <DonorPicker
                value={field.value}
                onSelect={(d) => {
                  field.onChange(d)
                  if (d) {
                    form.setValue('sponsor_name', d.full_name, { shouldValidate: true })
                    form.setValue('sponsor_phone', d.phone ?? '')
                  }
                }}
                onCreateNew={(name) => {
                  field.onChange(null)
                  form.setValue('sponsor_name', name, { shouldValidate: true })
                }}
              />
            )}
          />
        </Field>
        <Field label="Sponsor name" htmlFor="sp-name" required error={errors.sponsor_name?.message}>
          <Input id="sp-name" placeholder="Person, family or shop" disabled={!!donor} {...form.register('sponsor_name')} />
        </Field>
        <Field label="Phone" htmlFor="sp-phone" error={errors.sponsor_phone?.message}>
          <Input id="sp-phone" inputMode="tel" disabled={!!donor} {...form.register('sponsor_phone')} />
        </Field>
        <Field label="Sponsoring" htmlFor="sp-item" required error={errors.item?.message} className="sm:col-span-2">
          <Input id="sp-item" list="sp-item-ideas" placeholder="e.g. Ganesh idol" {...form.register('item')} />
          <datalist id="sp-item-ideas">
            {ITEM_IDEAS.map((i) => (
              <option key={i} value={i} />
            ))}
          </datalist>
        </Field>
        <Field label="Type" htmlFor="sp-kind">
          <Controller
            control={form.control}
            name="kind"
            render={({ field }) => (
              <Select
                id="sp-kind"
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                options={[
                  { value: 'in_kind', label: 'In kind', hint: 'An item or a service' },
                  { value: 'cash', label: 'Cash' },
                ]}
              />
            )}
          />
        </Field>
        <Field label="Value (approx.)" htmlFor="sp-value">
          <Controller control={form.control} name="value_paise" render={({ field }) => <AmountInput id="sp-value" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
        </Field>
        <Field label="Status" htmlFor="sp-status">
          <Controller
            control={form.control}
            name="status"
            render={({ field }) => (
              <Select
                id="sp-status"
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                options={[
                  { value: 'pledged', label: 'To confirm' },
                  { value: 'fulfilled', label: 'Fulfilled' },
                  { value: 'cancelled', label: 'Cancelled' },
                ]}
              />
            )}
          />
        </Field>
        <Field label="Notes" htmlFor="sp-notes" className="sm:col-span-2">
          <Textarea id="sp-notes" {...form.register('notes')} />
        </Field>
      </form>
    </Dialog>
  )
}
