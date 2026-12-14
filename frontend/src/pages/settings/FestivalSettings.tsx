import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { CalendarHeart, CheckCircle2, MapPin, PartyPopper, Plus, Save, Star } from 'lucide-react'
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
import { Input } from '@/components/ui/input'
import { Field, Switch } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { memberService } from '@/services/memberService'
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
            <Button onClick={() => setCreating(true)}>
              <Plus /> New festival
            </Button>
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
