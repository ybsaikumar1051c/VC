import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { CalendarHeart, CalendarPlus, CheckCircle2, History, Link2, MapPin, PartyPopper, Plus, Save, Star } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { celebrate } from '@/components/common/Celebration'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { AmountInput } from '@/components/forms/AmountInput'
import { DateInput } from '@/components/forms/DateInput'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input, Select } from '@/components/ui/input'
import { Field, Switch } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { memberService } from '@/services/memberService'
import { reportService } from '@/services/reportService'
import type { Festival } from '@/types/user'
import { formatINR } from '@/utils/currency'
import { formatDate } from '@/utils/date'
import { SettingsTabs } from './Profile'

const festivalSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter a name').max(120),
    year: z.coerce.number().int().min(2000).max(2100),
    location: z.string().trim().max(200).optional(),
    festival_date: z.string().optional(),
    start_date: z.string().min(1, 'Required'),
    end_date: z.string().min(1, 'Required'),
  })
  .refine((v) => v.end_date >= v.start_date, { message: 'End date must be on or after the start date', path: ['end_date'] })
type FestivalForm = z.infer<typeof festivalSchema>

export default function FestivalSettings() {
  const { festival, me, can, refresh, selectFestival } = useAuth()
  const canManage = can('settings.manage')
  const noFestival = !me?.memberships.length
  const { data: festivals } = useFetch(() => memberService.festivals(), [])
  const [params, setParams] = useSearchParams()
  const [creating, setCreatingState] = useState(params.get('new') === '1')
  const setCreating = (open: boolean) => {
    setCreatingState(open)
    if (!open && params.has('new')) setParams({}, { replace: true })
  }
  useEffect(() => {
    if (params.get('new') === '1') setCreatingState(true)
  }, [params])
  const [activating, setActivating] = useState(false)
  const [startingNext, setStartingNext] = useState(false)
  const [linking, setLinking] = useState(false)
  const allFestivals = festivals ?? me?.memberships.map((m) => m.festival) ?? []
  const previous = allFestivals.find((f) => f.id === festival?.previous_festival_id)
  const next = allFestivals.find((f) => f.previous_festival_id === festival?.id)
  const linkable = allFestivals.filter((f) => festival && f.id !== festival.id && f.start_date < festival.start_date)

  const form = useForm<FestivalForm>({ resolver: zodResolver(festivalSchema) })
  useEffect(() => {
    if (festival)
      form.reset({
        name: festival.name,
        year: festival.year,
        location: festival.location ?? '',
        festival_date: festival.festival_date ?? '',
        start_date: festival.start_date,
        end_date: festival.end_date,
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [festival])

  async function save(values: FestivalForm) {
    try {
      await memberService.updateFestival({ ...values, location: values.location || null, festival_date: values.festival_date || null })
      await refresh()
      toast.success('Festival details saved')
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Page>
      <PageHeader
        title="Settings"
        description={noFestival ? 'Create your first festival to start recording Chandha.' : undefined}
        actions={
          !noFestival && (
            <div className="flex flex-wrap gap-2">
              {canManage && !next && (
                <Button onClick={() => setStartingNext(true)}>
                  <CalendarPlus /> Start next year
                </Button>
              )}
              <Button variant={canManage && !next ? 'outline' : 'default'} onClick={() => setCreating(true)}>
                <Plus /> New festival
              </Button>
            </div>
          )
        }
      />
      {!noFestival && <SettingsTabs />}

      {noFestival ? (
        <motion.div initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} className="mx-auto max-w-xl">
          <Card className="overflow-hidden">
            <div className="festive-gradient flex items-center gap-3 p-6 text-white">
              <PartyPopper className="h-8 w-8" />
              <div>
                <p className="text-lg font-semibold">Welcome to Vinayaka Finance</p>
                <p className="text-sm text-white/85">You'll be the admin of the festival you create.</p>
              </div>
            </div>
            <CardContent className="pt-6">
              <CreateFestivalForm onDone={() => undefined} />
            </CardContent>
          </Card>
        </motion.div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                {festival?.name}
                {festival?.is_active && <Badge variant="success">Active</Badge>}
              </CardTitle>
              <CardDescription>The financial period limits which dates can be used for collections and expenses.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={form.handleSubmit(save)} className="grid gap-4 sm:grid-cols-2">
                <fieldset disabled={!canManage} className="contents">
                  <Field label="Festival name" htmlFor="f-name" error={form.formState.errors.name?.message} className="sm:col-span-2" required>
                    <Input id="f-name" {...form.register('name')} />
                  </Field>
                  <Field label="Year" htmlFor="f-year" error={form.formState.errors.year?.message} required>
                    <Input id="f-year" type="number" {...form.register('year')} />
                  </Field>
                  <Field label="Location / mandapam" htmlFor="f-loc">
                    <Input id="f-loc" {...form.register('location')} />
                  </Field>
                  <Field label="Chavithi date" htmlFor="f-date">
                    <DateInput id="f-date" {...form.register('festival_date')} />
                  </Field>
                  <div />
                  <Field label="Period starts" htmlFor="f-start" error={form.formState.errors.start_date?.message} required>
                    <DateInput id="f-start" {...form.register('start_date')} />
                  </Field>
                  <Field label="Period ends" htmlFor="f-end" error={form.formState.errors.end_date?.message} required>
                    <DateInput id="f-end" {...form.register('end_date')} />
                  </Field>
                </fieldset>
                {canManage && (
                  <div className="flex flex-wrap gap-2 sm:col-span-2">
                    <Button type="submit" loading={form.formState.isSubmitting} disabled={!form.formState.isDirty}>
                      <Save /> Save changes
                    </Button>
                    {!festival?.is_active && (
                      <Button type="button" variant="outline" onClick={() => setActivating(true)}>
                        <Star /> Make active festival
                      </Button>
                    )}
                  </div>
                )}
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-4 w-4 text-primary" /> Year to year
              </CardTitle>
              <CardDescription>The same festival comes every year. Link the years to carry donors forward and compare them.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground">Previous year:</span>
                {previous ? (
                  <button onClick={() => selectFestival(previous.id)} className="font-semibold text-primary hover:underline">{previous.name}</button>
                ) : festival?.previous_festival_id ? (
                  <span className="font-medium">Linked</span>
                ) : (
                  <span className="font-medium">Not linked</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-muted-foreground">Next year:</span>
                {next ? (
                  <button onClick={() => selectFestival(next.id)} className="font-semibold text-primary hover:underline">{next.name}</button>
                ) : (
                  <span className="font-medium">Not started</span>
                )}
              </div>
              {canManage && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {!next && (
                    <Button size="sm" onClick={() => setStartingNext(true)}>
                      <CalendarPlus /> Start next year from this one
                    </Button>
                  )}
                  {!festival?.previous_festival_id && linkable.length > 0 && (
                    <Button size="sm" variant="outline" onClick={() => setLinking(true)}>
                      <Link2 /> Link previous year
                    </Button>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
          </div>

          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle>Your festivals</CardTitle>
              <Button size="sm" variant="outline" onClick={() => setCreating(true)}>
                <Plus /> New
              </Button>
            </CardHeader>
            <CardContent>
              <motion.ul variants={stagger} initial="hidden" animate="show" className="space-y-2">
                {(festivals ?? me?.memberships.map((m) => m.festival) ?? []).map((f) => (
                  <motion.li key={f.id} variants={riseIn}>
                    <button
                      onClick={() => selectFestival(f.id)}
                      className={cn('flex w-full items-center gap-3 rounded-xl border p-3 text-left transition hover:border-primary/40 hover:bg-muted/40', f.id === festival?.id && 'border-primary bg-primary/5')}
                    >
                      <CalendarHeart className="h-5 w-5 shrink-0 text-primary" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{f.name}</p>
                        <p className="flex items-center gap-1 truncate text-xs text-muted-foreground">
                          {f.location && (
                            <>
                              <MapPin className="h-3 w-3" /> {f.location} ·
                            </>
                          )}{' '}
                          {formatDate(f.start_date)}
                        </p>
                      </div>
                      {f.is_active && <CheckCircle2 className="h-4 w-4 text-success" aria-label="Active" />}
                    </button>
                  </motion.li>
                ))}
              </motion.ul>
            </CardContent>
          </Card>
        </div>
      )}

      <Dialog open={creating} onOpenChange={setCreating} title="New festival" description="Only admins can create festivals. You'll be the admin of the new one.">
        <CreateFestivalForm onDone={() => setCreating(false)} />
      </Dialog>
      <Dialog
        open={startingNext}
        onOpenChange={setStartingNext}
        title="Start next year"
        description={festival ? `A new festival for next year, carried forward from ${festival.name}. This year's records stay as they are.` : undefined}
      >
        {festival && startingNext && <StartNextForm from={festival} onDone={() => setStartingNext(false)} />}
      </Dialog>
      <Dialog open={linking} onOpenChange={setLinking} title="Link previous year" description="Use this when last year's festival was created separately. Donors are matched by phone number, or by name when there is no phone.">
        {festival && linking && <LinkPreviousForm options={linkable} onDone={() => setLinking(false)} />}
      </Dialog>
      <ConfirmDialog
        open={activating}
        onOpenChange={setActivating}
        title="Make this the active festival?"
        description="Only one festival is active at a time. Everyone sees the active festival by default when they sign in."
        confirmLabel="Make active"
        onConfirm={async () => {
          await memberService.activateFestival()
          await refresh()
          notifyDataChanged()
          toast.success(`${festival?.name} is now active`)
          setActivating(false)
        }}
      />
    </Page>
  )
}

const createSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter a name').max(120),
    year: z.coerce.number().int().min(2000).max(2100),
    location: z.string().trim().max(200).optional(),
    start_date: z.string().min(1, 'Required'),
    end_date: z.string().min(1, 'Required'),
    opening_balance_paise: z.number().int().min(0).nullable(),
    make_active: z.boolean(),
  })
  .refine((v) => v.end_date >= v.start_date, { message: 'End date must be on or after the start date', path: ['end_date'] })
type CreateForm = z.infer<typeof createSchema>

function CreateFestivalForm({ onDone }: { onDone: () => void }) {
  const { refresh, selectFestival } = useAuth()
  const year = new Date().getFullYear()
  const form = useForm<CreateForm>({
    resolver: zodResolver(createSchema),
    defaultValues: { name: `Vinayaka Chavithi ${year}`, year, location: '', start_date: `${year}-07-01`, end_date: `${year}-09-30`, opening_balance_paise: null, make_active: true },
  })
  const { errors, isSubmitting } = form.formState

  async function submit(values: CreateForm) {
    try {
      const f = await memberService.createFestival({ ...values, location: values.location || null, opening_balance_paise: values.opening_balance_paise ?? 0 })
      await refresh()
      selectFestival(f.id)
      notifyDataChanged()
      celebrate()
      toast.success(`${f.name} created — Ganapati Bappa Morya!`)
      onDone()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <form onSubmit={form.handleSubmit(submit)} className="grid gap-4 sm:grid-cols-2">
      <Field label="Festival name" htmlFor="c-name" error={errors.name?.message} className="sm:col-span-2" required>
        <Input id="c-name" {...form.register('name')} />
      </Field>
      <Field label="Year" htmlFor="c-year" error={errors.year?.message} required>
        <Input id="c-year" type="number" {...form.register('year')} />
      </Field>
      <Field label="Location / mandapam" htmlFor="c-loc">
        <Input id="c-loc" placeholder="e.g. Gandhi Nagar, Hyderabad" {...form.register('location')} />
      </Field>
      <Field label="Period starts" htmlFor="c-start" error={errors.start_date?.message} required>
        <DateInput id="c-start" {...form.register('start_date')} />
      </Field>
      <Field label="Period ends" htmlFor="c-end" error={errors.end_date?.message} required>
        <DateInput id="c-end" {...form.register('end_date')} />
      </Field>
      <Field label="Opening balance (carried from last year)" htmlFor="c-open" hint="Posted once to the ledger as an opening credit." className="sm:col-span-2">
        <Controller control={form.control} name="opening_balance_paise" render={({ field }) => <AmountInput id="c-open" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
      </Field>
      <label className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm sm:col-span-2">
        <span>
          <span className="font-medium">Make it the active festival</span>
          <span className="block text-xs text-muted-foreground">Everyone lands on the active festival when they sign in.</span>
        </span>
        <Controller control={form.control} name="make_active" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} />} />
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
          <PartyPopper /> Create festival
        </Button>
      </div>
    </form>
  )
}

const shiftYear = (d: string | null | undefined, by = 1) => (d ? `${Number(d.slice(0, 4)) + by}${d.slice(4)}`.replace(/-02-29$/, '-02-28') : '')

const nextSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter a name').max(120),
    year: z.coerce.number().int().min(2000).max(2100),
    location: z.string().trim().max(200).optional(),
    festival_date: z.string().optional(),
    start_date: z.string().min(1, 'Required'),
    end_date: z.string().min(1, 'Required'),
    carry_balance: z.boolean(),
    copy_donors: z.boolean(),
    copy_members: z.boolean(),
    copy_categories: z.boolean(),
    make_active: z.boolean(),
  })
  .refine((v) => v.end_date >= v.start_date, { message: 'End date must be on or after the start date', path: ['end_date'] })
type NextForm = z.infer<typeof nextSchema>

function StartNextForm({ from, onDone }: { from: Festival; onDone: () => void }) {
  const { refresh, selectFestival } = useAuth()
  const { data: years } = useFetch(() => reportService.comparison(), [from.id])
  const { data: members } = useFetch(() => memberService.list(), [from.id])
  const cur = years?.find((y) => y.is_current)
  const nextYear = from.year + 1
  const form = useForm<NextForm>({
    resolver: zodResolver(nextSchema),
    defaultValues: {
      name: from.name.includes(String(from.year)) ? from.name.replace(String(from.year), String(nextYear)) : `${from.name} ${nextYear}`,
      year: nextYear,
      location: from.location ?? '',
      festival_date: '',
      start_date: shiftYear(from.start_date),
      end_date: shiftYear(from.end_date),
      carry_balance: true,
      copy_donors: true,
      copy_members: true,
      copy_categories: true,
      make_active: true,
    },
  })
  const { errors, isSubmitting } = form.formState
  const otherMembers = members ? members.filter((m) => m.is_active).length - 1 : null

  async function submit(values: NextForm) {
    if (values.start_date <= from.start_date) {
      form.setError('start_date', { message: `Must be after ${formatDate(from.start_date)}` })
      return
    }
    try {
      const f = await memberService.startNextFestival({ ...values, location: values.location || null, festival_date: values.festival_date || null })
      await refresh()
      selectFestival(f.id)
      notifyDataChanged()
      celebrate()
      toast.success(`${f.name} is ready`, { description: values.copy_donors ? 'Donors from last year are on the list — just record this year\'s Chandha.' : undefined })
      onDone()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const carry: { name: 'carry_balance' | 'copy_donors' | 'copy_members' | 'copy_categories'; title: string; detail: string }[] = [
    { name: 'copy_donors', title: 'Donor list', detail: cur ? `${cur.donor_count} donors, linked so you can see what each gave last year` : 'Linked so you can see what each gave last year' },
    { name: 'carry_balance', title: 'Closing balance as opening balance', detail: cur ? `${formatINR(cur.balance_paise)} posted once to the new ledger` : 'Posted once to the new ledger' },
    { name: 'copy_members', title: 'Committee members and roles', detail: otherMembers != null ? `${otherMembers} other member${otherMembers === 1 ? '' : 's'} keep their roles` : 'Everyone keeps their role' },
    { name: 'copy_categories', title: 'Expense categories and budgets', detail: 'Same categories, colours and budgets to start from' },
  ]

  return (
    <form onSubmit={form.handleSubmit(submit)} className="grid gap-4 sm:grid-cols-2">
      <Field label="Festival name" htmlFor="n-name" error={errors.name?.message} className="sm:col-span-2" required>
        <Input id="n-name" {...form.register('name')} />
      </Field>
      <Field label="Year" htmlFor="n-year" error={errors.year?.message} required>
        <Input id="n-year" type="number" {...form.register('year')} />
      </Field>
      <Field label="Chavithi date" htmlFor="n-date" hint="Leave blank if not fixed yet">
        <DateInput id="n-date" {...form.register('festival_date')} />
      </Field>
      <Field label="Period starts" htmlFor="n-start" error={errors.start_date?.message} required>
        <DateInput id="n-start" {...form.register('start_date')} />
      </Field>
      <Field label="Period ends" htmlFor="n-end" error={errors.end_date?.message} required>
        <DateInput id="n-end" {...form.register('end_date')} />
      </Field>
      <Field label="Location / mandapam" htmlFor="n-loc" className="sm:col-span-2">
        <Input id="n-loc" {...form.register('location')} />
      </Field>
      <div className="space-y-2 sm:col-span-2">
        <p className="text-sm font-medium">Carry forward</p>
        {carry.map((c) => (
          <label key={c.name} className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm">
            <span>
              <span className="font-medium">{c.title}</span>
              <span className="block text-xs text-muted-foreground">{c.detail}</span>
            </span>
            <Controller control={form.control} name={c.name} render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} aria-label={c.title} />} />
          </label>
        ))}
        <label className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm">
          <span>
            <span className="font-medium">Make it the active festival</span>
            <span className="block text-xs text-muted-foreground">Everyone lands on the new year when they sign in. {from.name} stays available.</span>
          </span>
          <Controller control={form.control} name="make_active" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Make active" />} />
        </label>
      </div>
      <div className="sm:col-span-2">
        <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
          <CalendarPlus /> Start {form.watch('year') || nextYear}
        </Button>
      </div>
    </form>
  )
}

function LinkPreviousForm({ options, onDone }: { options: Festival[]; onDone: () => void }) {
  const { refresh } = useAuth()
  const sorted = [...options].sort((a, b) => b.start_date.localeCompare(a.start_date))
  const [choice, setChoice] = useState(sorted[0]?.id ?? '')
  const [busy, setBusy] = useState(false)
  async function link() {
    setBusy(true)
    try {
      await memberService.linkPreviousFestival(choice)
      await refresh()
      notifyDataChanged()
      toast.success('Years linked', { description: 'Donors now show what they gave last year, and Compare years is available in Reports.' })
      onDone()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-4">
      <Field label="Previous year's festival" htmlFor="l-prev">
        <Select id="l-prev" value={choice} onChange={(e) => setChoice(e.target.value)}>
          {sorted.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name} ({formatDate(f.start_date)})
            </option>
          ))}
        </Select>
      </Field>
      <Button className="w-full" onClick={link} loading={busy} disabled={!choice}>
        <Link2 /> Link years
      </Button>
    </div>
  )
}
