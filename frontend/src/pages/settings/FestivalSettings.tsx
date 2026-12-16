import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { CalendarHeart, CalendarPlus, CheckCircle2, History, Link2, MapPin, PartyPopper, Plus, Save, Star, Unlink, Wallet } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { celebrate } from '@/components/common/Celebration'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { AmountInput } from '@/components/forms/AmountInput'
import { DatePicker } from '@/components/forms/DatePicker'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Field, Switch } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { YearStatusPill } from '@/components/layout/YearSwitcher'
import { groupFestivalYears } from '@/lib/festivalYears'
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
    committee_name: z.string().trim().max(120).optional(),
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
  const [startingNext, setStartingNextState] = useState(params.get('next') === '1')
  const [addingPrevious, setAddingPreviousState] = useState(params.get('previous') === '1')
  const [linking, setLinking] = useState(false)
  const [carrying, setCarrying] = useState(false)
  const [uncarrying, setUncarrying] = useState(false)
  const [unlinking, setUnlinking] = useState(false)
  const clearParam = (key: string) => {
    if (params.has(key)) {
      const next = new URLSearchParams(params)
      next.delete(key)
      setParams(next, { replace: true })
    }
  }
  const setStartingNext = (open: boolean) => {
    setStartingNextState(open)
    if (!open) clearParam('next')
  }
  const setAddingPrevious = (open: boolean) => {
    setAddingPreviousState(open)
    if (!open) clearParam('previous')
  }
  useEffect(() => {
    if (params.get('next') === '1') setStartingNextState(true)
    if (params.get('previous') === '1') setAddingPreviousState(true)
  }, [params])
  const { data: years, reload: reloadYears } = useFetch(() => reportService.comparison(), [festival?.id], { enabled: !!festival })
  const thisYear = years?.find((y) => y.is_current)
  const lastYear = years && thisYear ? years[years.indexOf(thisYear) - 1] : undefined
  const carried = (thisYear?.opening_paise ?? 0) > 0
  const canCarry = canManage && !!festival?.previous_festival_id && !!thisYear && (carried || (lastYear?.balance_paise ?? 0) > 0)
  const seriesYears = groupFestivalYears(me?.memberships ?? []).find((s) => s.years.some((y) => y.festival.id === festival?.id))?.years ?? []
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
        committee_name: festival.committee_name ?? '',
        festival_date: festival.festival_date ?? '',
        start_date: festival.start_date,
        end_date: festival.end_date,
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [festival])

  async function save(values: FestivalForm) {
    try {
      await memberService.updateFestival({ ...values, location: values.location || null, committee_name: values.committee_name || null, festival_date: values.festival_date || null })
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
                <p className="text-lg font-semibold">Welcome to Chanda Book</p>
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
                  <Field label="Committee name" htmlFor="f-committee" className="sm:col-span-2" hint="Shown on receipts; carried into next year">
                    <Input id="f-committee" placeholder="e.g. Sri Vinayaka Yuvajana Sangham" {...form.register('committee_name')} />
                  </Field>
                  <Field label="Year" htmlFor="f-year" error={form.formState.errors.year?.message} required>
                    <Input id="f-year" type="number" {...form.register('year')} />
                  </Field>
                  <Field label="Location / mandapam" htmlFor="f-loc">
                    <Input id="f-loc" {...form.register('location')} />
                  </Field>
                  <Field label="Chavithi date" htmlFor="f-date">
                    <Controller control={form.control} name="festival_date" render={({ field }) => <DatePicker id="f-date" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
                  </Field>
                  <div />
                  <Field label="Period starts" htmlFor="f-start" error={form.formState.errors.start_date?.message} required>
                    <Controller control={form.control} name="start_date" render={({ field }) => <DatePicker id="f-start" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
                  </Field>
                  <Field label="Period ends" htmlFor="f-end" error={form.formState.errors.end_date?.message} required>
                    <Controller control={form.control} name="end_date" render={({ field }) => <DatePicker id="f-end" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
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

          {thisYear && (
            <OpeningBalanceCard
              current={thisYear.opening_paise}
              canManage={canManage}
              onSaved={() => {
                reloadYears()
                notifyDataChanged()
              }}
            />
          )}

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <History className="h-4 w-4 text-primary" /> Festival years
              </CardTitle>
              <CardDescription>The same festival comes every year. Each year keeps its own ledger; donors, committee, events, sponsors and the balance carry forward.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4 text-sm">
              <motion.ul variants={stagger} initial="hidden" animate="show" className="divide-y rounded-xl border">
                {seriesYears.map((y) => {
                  const totals = years?.find((c) => c.festival_id === y.festival.id)
                  return (
                    <motion.li key={y.festival.id} variants={riseIn}>
                      <button
                        onClick={() => selectFestival(y.festival.id)}
                        className={cn('flex w-full items-center gap-3 px-3 py-3 text-left transition hover:bg-muted/40', y.festival.id === festival?.id && 'bg-primary/5')}
                      >
                        <span className="w-12 font-display text-lg font-bold tabular">{y.festival.year}</span>
                        <div className="min-w-0 flex-1">
                          <YearStatusPill status={y.status} />
                          <p className="mt-1 truncate text-xs text-muted-foreground">{y.description}</p>
                        </div>
                        {totals && (
                          <div className="hidden text-right sm:block">
                            <p className="font-semibold tabular">{formatINR(totals.collections_paise + totals.auctions_paise)}</p>
                            <p className="text-[11px] text-muted-foreground">collected · balance {formatINR(totals.balance_paise)}</p>
                          </div>
                        )}
                        {y.festival.id === festival?.id && <CheckCircle2 className="h-4 w-4 shrink-0 text-primary" aria-label="Selected" />}
                      </button>
                    </motion.li>
                  )
                })}
              </motion.ul>
              {canCarry && (
                <label className={cn('flex items-center gap-3 rounded-xl border p-3', carried ? 'border-primary/30 bg-primary/5' : 'bg-muted/30')}>
                  <Wallet className="h-5 w-5 shrink-0 text-primary" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">Carry forward previous year's amount</span>
                    <span className="block text-xs text-muted-foreground">
                      {carried
                        ? `${formatINR(thisYear!.opening_paise)} from ${lastYear?.year ?? 'last year'} is this year's opening balance.`
                        : `${lastYear?.year ?? 'Last year'} closed with ${formatINR(lastYear?.balance_paise ?? 0)}. It is not added to ${festival?.year}.`}
                    </span>
                  </span>
                  <Switch checked={carried} onCheckedChange={(on) => (on ? setCarrying(true) : setUncarrying(true))} aria-label="Carry forward previous year's amount" />
                </label>
              )}
              {canManage && (
                <div className="flex flex-wrap gap-2">
                  {!next && (
                    <Button size="sm" className="h-auto min-h-9 whitespace-normal text-left" onClick={() => setStartingNext(true)}>
                      <CalendarPlus /> Add {(festival?.year ?? 0) + 1} (carry forward)
                    </Button>
                  )}
                  {!festival?.previous_festival_id && (
                    <Button size="sm" variant="outline" onClick={() => setAddingPrevious(true)}>
                      <History /> Add an earlier year
                    </Button>
                  )}
                  {!festival?.previous_festival_id && linkable.length > 0 && (
                    <Button size="sm" variant="outline" onClick={() => setLinking(true)}>
                      <Link2 /> Link an existing year
                    </Button>
                  )}
                  {festival?.previous_festival_id && (
                    <Button size="sm" variant="ghost" className="h-auto min-h-9 whitespace-normal text-left" onClick={() => setUnlinking(true)}>
                      <Unlink /> Unlink from {previous ? previous.name : 'previous year'}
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
      <Dialog
        open={addingPrevious}
        onOpenChange={setAddingPrevious}
        title="Add an earlier year"
        description={festival ? `Add a year before ${festival.name} to keep its records here too. It is not made active.` : undefined}
      >
        {festival && addingPrevious && <AddPreviousForm before={festival} onDone={() => setAddingPrevious(false)} />}
      </Dialog>
      <ConfirmDialog
        open={carrying}
        onOpenChange={setCarrying}
        title={`Carry ${lastYear ? formatINR(lastYear.balance_paise) : 'the balance'} forward?`}
        description={`${lastYear?.name ?? 'Last year'}'s closing balance is added to ${festival?.name ?? 'this year'}'s ledger as the opening balance. You can switch it off later.`}
        confirmLabel="Carry forward"
        onConfirm={async () => {
          try {
            const r = await memberService.carryForward()
            notifyDataChanged()
            reloadYears()
            toast.success(`${formatINR(r.carried_paise)} carried forward`)
          } catch (e) {
            toast.error(errorMessage(e))
          }
          setCarrying(false)
        }}
      />
      <ConfirmDialog
        open={uncarrying}
        onOpenChange={setUncarrying}
        title={`Don't carry ${thisYear ? formatINR(thisYear.opening_paise) : 'the balance'} forward?`}
        description={`${festival?.name ?? 'This year'} starts from ₹0 instead. A reversal entry cancels the opening balance in the ledger, so the history stays complete. You can switch it back on later.`}
        confirmLabel="Don't carry forward"
        onConfirm={async () => {
          try {
            const r = await memberService.removeCarryForward()
            notifyDataChanged()
            reloadYears()
            toast.success(`${formatINR(r.removed_paise)} no longer carried forward`)
          } catch (e) {
            toast.error(errorMessage(e))
          }
          setUncarrying(false)
        }}
      />
      <ConfirmDialog
        open={unlinking}
        onOpenChange={setUnlinking}
        title={`Unlink ${festival?.name ?? 'this festival'} from ${previous?.name ?? 'the previous year'}?`}
        description="Use this when two different festivals were linked by mistake. This festival becomes its own festival again: its donors stop showing last year's amounts and Compare years starts from it. No money records are changed."
        confirmLabel="Unlink"
        onConfirm={async () => {
          try {
            await memberService.unlinkPreviousFestival()
            await refresh()
            notifyDataChanged()
            reloadYears()
            toast.success('Years unlinked')
          } catch (e) {
            toast.error(errorMessage(e))
          }
          setUnlinking(false)
        }}
      />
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

function OpeningBalanceCard({ current, canManage, onSaved }: { current: number; canManage: boolean; onSaved: () => void }) {
  const [value, setValue] = useState<number | null>(current)
  const [busy, setBusy] = useState(false)
  useEffect(() => setValue(current), [current])
  const next = value ?? 0
  async function save() {
    setBusy(true)
    try {
      await memberService.setOpeningBalance(next)
      toast.success(next ? `Opening balance set to ${formatINR(next)}` : 'Opening balance removed')
      onSaved()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Wallet className="h-5 w-5 text-primary" /> Opening balance
        </CardTitle>
        <CardDescription>Money the committee already had when this year started. Changes are recorded in the ledger as corrections, so the history stays complete.</CardDescription>
      </CardHeader>
      <CardContent>
        {canManage ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <Field label="Amount" htmlFor="o-amount" className="flex-1" hint="Enter 0 to remove it">
              <AmountInput id="o-amount" value={value} onChange={setValue} />
            </Field>
            <Button onClick={save} loading={busy} disabled={next === current} className="sm:mb-5">
              <Save /> Save
            </Button>
          </div>
        ) : (
          <p className="text-2xl font-semibold tabular">{formatINR(current)}</p>
        )}
      </CardContent>
    </Card>
  )
}

const createSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter a name').max(120),
    year: z.coerce.number().int().min(2000).max(2100),
    location: z.string().trim().max(200).optional(),
    committee_name: z.string().trim().min(2, 'Enter the committee name').max(120),
    festival_date: z.string().optional(),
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
    defaultValues: { name: `Vinayaka Chavithi ${year}`, year, location: '', committee_name: '', festival_date: '', start_date: `${year}-07-01`, end_date: `${year}-09-30`, opening_balance_paise: null, make_active: true },
  })
  const { errors, isSubmitting } = form.formState

  async function submit(values: CreateForm) {
    try {
      const f = await memberService.createFestival({ ...values, location: values.location || null, festival_date: values.festival_date || null, opening_balance_paise: values.opening_balance_paise ?? 0 })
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
      <Field label="Committee name" htmlFor="c-committee" error={errors.committee_name?.message} className="sm:col-span-2" hint="Shown on receipts. You can change it later, and it carries into next year." required>
        <Input id="c-committee" placeholder="e.g. Sri Vinayaka Yuvajana Sangham" {...form.register('committee_name')} />
      </Field>
      <Field label="Festival day (Chavithi)" htmlFor="c-date" hint="Leave blank if not fixed yet">
        <Controller control={form.control} name="festival_date" render={({ field }) => <DatePicker id="c-date" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
      </Field>
      <Field label="Location / mandapam" htmlFor="c-loc">
        <Input id="c-loc" placeholder="e.g. Gandhi Nagar, Hyderabad" {...form.register('location')} />
      </Field>
      <Field label="Period starts" htmlFor="c-start" error={errors.start_date?.message} required>
        <Controller control={form.control} name="start_date" render={({ field }) => <DatePicker id="c-start" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
      </Field>
      <Field label="Period ends" htmlFor="c-end" error={errors.end_date?.message} required>
        <Controller control={form.control} name="end_date" render={({ field }) => <DatePicker id="c-end" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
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
    committee_name: z.string().trim().max(120).optional(),
    festival_date: z.string().optional(),
    start_date: z.string().min(1, 'Required'),
    end_date: z.string().min(1, 'Required'),
    carry_balance: z.boolean(),
    copy_donors: z.boolean(),
    copy_members: z.boolean(),
    copy_categories: z.boolean(),
    copy_events: z.boolean(),
    copy_sponsors: z.boolean(),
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
      committee_name: from.committee_name ?? '',
      festival_date: '',
      start_date: shiftYear(from.start_date),
      end_date: shiftYear(from.end_date),
      carry_balance: true,
      copy_donors: true,
      copy_members: true,
      copy_categories: true,
      copy_events: true,
      copy_sponsors: true,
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
      const f = await memberService.startNextFestival({ ...values, location: values.location || null, committee_name: values.committee_name || null, festival_date: values.festival_date || null })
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

  const carry: { name: 'carry_balance' | 'copy_donors' | 'copy_members' | 'copy_categories' | 'copy_events' | 'copy_sponsors'; title: string; detail: string }[] = [
    { name: 'copy_donors', title: 'Donor list', detail: cur ? `${cur.donor_count} donors, linked so you can see what each gave last year` : 'Linked so you can see what each gave last year' },
    { name: 'carry_balance', title: 'Closing balance as opening balance', detail: cur ? `${formatINR(cur.balance_paise)} posted once to the new ledger` : 'Posted once to the new ledger' },
    { name: 'copy_members', title: 'Committee members and roles', detail: otherMembers != null ? `${otherMembers} other member${otherMembers === 1 ? '' : 's'} keep their roles` : 'Everyone keeps their role' },
    { name: 'copy_categories', title: 'Expense categories and budgets', detail: 'Same categories, colours and budgets to start from' },
    { name: 'copy_events', title: 'Events and reminders', detail: 'Same poojas, auction and procession, moved to the new dates' },
    { name: 'copy_sponsors', title: 'Sponsors', detail: cur?.sponsor_count ? `${cur.sponsor_count} sponsor${cur.sponsor_count === 1 ? '' : 's'}, marked “to confirm” again` : 'Marked “to confirm” again' },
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
        <Controller control={form.control} name="festival_date" render={({ field }) => <DatePicker id="n-date" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
      </Field>
      <Field label="Period starts" htmlFor="n-start" error={errors.start_date?.message} required>
        <Controller control={form.control} name="start_date" render={({ field }) => <DatePicker id="n-start" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
      </Field>
      <Field label="Period ends" htmlFor="n-end" error={errors.end_date?.message} required>
        <Controller control={form.control} name="end_date" render={({ field }) => <DatePicker id="n-end" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
      </Field>
      <Field label="Committee name" htmlFor="n-committee" className="sm:col-span-2" hint="Carried from this year; change it if the committee is new">
        <Input id="n-committee" {...form.register('committee_name')} />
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
        <Select
          id="l-prev"
          value={choice}
          onValueChange={setChoice}
          placeholder="Choose a year"
          options={sorted.map((f) => ({ value: f.id, label: f.name, hint: `Starts ${formatDate(f.start_date)}` }))}
        />
      </Field>
      <Button className="w-full" onClick={link} loading={busy} disabled={!choice}>
        <Link2 /> Link years
      </Button>
    </div>
  )
}

const previousSchema = z
  .object({
    name: z.string().trim().min(2, 'Enter a name').max(120),
    year: z.coerce.number().int().min(2000).max(2100),
    location: z.string().trim().max(200).optional(),
    committee_name: z.string().trim().max(120).optional(),
    festival_date: z.string().optional(),
    start_date: z.string().min(1, 'Required'),
    end_date: z.string().min(1, 'Required'),
    copy_donors: z.boolean(),
  })
  .refine((v) => v.end_date >= v.start_date, { message: 'End date must be on or after the start date', path: ['end_date'] })
type PreviousForm = z.infer<typeof previousSchema>

function AddPreviousForm({ before, onDone }: { before: Festival; onDone: () => void }) {
  const { refresh, selectFestival } = useAuth()
  const year = before.year - 1
  const form = useForm<PreviousForm>({
    resolver: zodResolver(previousSchema),
    defaultValues: {
      name: before.name.includes(String(before.year)) ? before.name.replace(String(before.year), String(year)) : `${before.name} ${year}`,
      year,
      location: before.location ?? '',
      committee_name: before.committee_name ?? '',
      festival_date: before.festival_date ? shiftYear(before.festival_date, -1) : '',
      start_date: shiftYear(before.start_date, -1),
      end_date: shiftYear(before.end_date, -1),
      copy_donors: true,
    },
  })
  const { errors, isSubmitting } = form.formState

  async function submit(values: PreviousForm) {
    if (values.start_date >= before.start_date) {
      form.setError('start_date', { message: `Must be before ${formatDate(before.start_date)}` })
      return
    }
    try {
      const f = await memberService.addPreviousFestival({ ...values, location: values.location || null, committee_name: values.committee_name || null, festival_date: values.festival_date || null })
      await refresh()
      selectFestival(f.id)
      notifyDataChanged()
      toast.success(`${f.name} added`, { description: values.copy_donors ? 'The donor list is ready — record what each person gave that year.' : undefined })
      onDone()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <form onSubmit={form.handleSubmit(submit)} className="grid gap-4 sm:grid-cols-2">
      <Field label="Festival name" htmlFor="p-name" error={errors.name?.message} className="sm:col-span-2" required>
        <Input id="p-name" {...form.register('name')} />
      </Field>
      <Field label="Year" htmlFor="p-year" error={errors.year?.message} required>
        <Input id="p-year" type="number" {...form.register('year')} />
      </Field>
      <Field label="Chavithi date" htmlFor="p-date">
        <Controller control={form.control} name="festival_date" render={({ field }) => <DatePicker id="p-date" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
      </Field>
      <Field label="Period starts" htmlFor="p-start" error={errors.start_date?.message} required>
        <Controller control={form.control} name="start_date" render={({ field }) => <DatePicker id="p-start" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
      </Field>
      <Field label="Period ends" htmlFor="p-end" error={errors.end_date?.message} required>
        <Controller control={form.control} name="end_date" render={({ field }) => <DatePicker id="p-end" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
      </Field>
      <Field label="Committee name" htmlFor="p-committee" className="sm:col-span-2">
        <Input id="p-committee" {...form.register('committee_name')} />
      </Field>
      <label className="flex items-center justify-between gap-3 rounded-xl border p-3 text-sm sm:col-span-2">
        <span>
          <span className="font-medium">Copy {before.year}'s donor list</span>
          <span className="block text-xs text-muted-foreground">So you can record what each person gave in {form.watch('year') || year}. Their {before.year} records link back to it.</span>
        </span>
        <Controller control={form.control} name="copy_donors" render={({ field }) => <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Copy donors" />} />
      </label>
      <div className="sm:col-span-2">
        <Button type="submit" className="w-full" size="lg" loading={isSubmitting}>
          <History /> Add {form.watch('year') || year}
        </Button>
      </div>
    </form>
  )
}
