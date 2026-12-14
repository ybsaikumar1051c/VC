import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import {
  Ban,
  BellPlus,
  BellRing,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  MapPin,
  Pencil,
  Plus,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { DatePicker } from '@/components/forms/DatePicker'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { Select } from '@/components/ui/select'
import { Field, Tabs } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { EVENT_ICON } from '@/lib/eventIcons'
import { downloadICS } from '@/lib/ics'
import { EVENT_KIND_LABEL, formatTime, notificationsSupported, whenLabel } from '@/lib/reminders'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { eventService } from '@/services/eventService'
import type { FestivalEvent } from '@/types/event'
import { daysUntil, formatDate, todayISO } from '@/utils/date'


type Scope = 'upcoming' | 'past' | 'all'
const SCOPES: { value: Scope; label: string }[] = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
  { value: 'all', label: 'All' },
]

export default function Events() {
  const { festival, can } = useAuth()
  const canManage = can('settings.manage')
  const [scope, setScope] = useState<Scope>('upcoming')
  const [editing, setEditing] = useState<FestivalEvent | 'new' | null>(null)
  const { data: all, loading, error, reload } = useFetch(() => eventService.list('all'), [festival?.id], { enabled: !!festival })
  const today = todayISO()
  const events = (all ?? []).filter((e) =>
    scope === 'upcoming' ? e.status === 'scheduled' && e.event_date >= today : scope === 'past' ? e.status !== 'scheduled' || e.event_date < today : true,
  )
  if (scope === 'past') events.reverse()
  const counts = {
    upcoming: (all ?? []).filter((e) => e.status === 'scheduled' && e.event_date >= today).length,
    past: (all ?? []).filter((e) => e.status !== 'scheduled' || e.event_date < today).length,
    all: all?.length ?? 0,
  }
  const festDays = daysUntil(festival?.festival_date)

  async function setStatus(e: FestivalEvent, status: 'done' | 'cancelled' | 'scheduled') {
    try {
      await eventService.update(e.id, { status })
      toast.success(status === 'done' ? `${e.title} marked done` : status === 'cancelled' ? `${e.title} cancelled` : `${e.title} is scheduled again`)
      notifyDataChanged()
      reload()
    } catch (err) {
      toast.error(errorMessage(err))
    }
  }

  return (
    <Page>
      <PageHeader
        title="Events & reminders"
        description="Poojas, the auction, the procession and committee meetings. Each event reminds everyone a few days before, and next year's festival gets the same events with new dates."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => downloadICS(all ?? [], festival, `${festival?.name ?? 'festival'}.ics`)} disabled={!all?.length && !festival?.festival_date}>
              <Download /> Add to phone calendar
            </Button>
            {canManage && (
              <Button onClick={() => setEditing('new')}>
                <Plus /> Add event
              </Button>
            )}
          </div>
        }
      />

      <NotificationPrompt />

      {festival?.festival_date && festDays !== null && festDays >= 0 && (
        <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="hero-card relative overflow-hidden rounded-3xl p-5 text-white shadow-lift">
          <div className="rangoli-pattern absolute inset-0 opacity-25 mix-blend-overlay" />
          <div className="relative flex flex-wrap items-center gap-4">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/20 text-2xl">🪔</span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wider text-white/75">Festival day</p>
              <p className="text-lg font-semibold">{formatDate(festival.festival_date)}</p>
            </div>
            <p className="text-3xl font-bold tabular">{festDays === 0 ? 'Today!' : `${festDays} day${festDays === 1 ? '' : 's'}`}</p>
          </div>
        </motion.div>
      )}

      <Tabs id="event-scope" value={scope} onChange={setScope} options={SCOPES.map((s) => ({ ...s, count: all ? counts[s.value] : undefined }))} />

      {error && !all ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !all ? (
        <CardsSkeleton count={4} />
      ) : !events.length ? (
        <Card>
          <EmptyState
            icon={CalendarDays}
            title={scope === 'upcoming' ? 'No upcoming events' : scope === 'past' ? 'No past events yet' : 'No events yet'}
            description={canManage ? 'Add the pratishtapana, laddu auction, procession and meetings. Everyone gets a reminder before each one.' : 'The committee has not added any events yet.'}
            action={
              canManage && (
                <Button onClick={() => setEditing('new')}>
                  <CalendarPlus /> Add the first event
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <motion.ol key={scope} variants={stagger} initial="hidden" animate="show" className="relative space-y-3 before:absolute before:bottom-4 before:left-[27px] before:top-4 before:w-px before:bg-border sm:before:left-[35px]">
          {events.map((e) => (
            <EventRow key={e.id} event={e} canManage={canManage} onEdit={() => setEditing(e)} onStatus={(s) => setStatus(e, s)} />
          ))}
        </motion.ol>
      )}

      <EventDialog event={editing} onClose={() => setEditing(null)} onSaved={reload} defaultDate={festival?.festival_date ?? today} />
    </Page>
  )
}

function EventRow({ event: e, canManage, onEdit, onStatus }: { event: FestivalEvent; canManage: boolean; onEdit: () => void; onStatus: (s: 'done' | 'cancelled' | 'scheduled') => void }) {
  const Icon = EVENT_ICON[e.kind] ?? Sparkles
  const days = daysUntil(e.event_date) ?? 0
  const scheduled = e.status === 'scheduled'
  const remindingNow = scheduled && days >= 0 && days <= e.remind_days_before
  const d = new Date(`${e.event_date}T00:00:00`)
  return (
    <motion.li variants={riseIn} className="relative flex gap-3 sm:gap-4">
      <div className={cn('z-10 flex w-14 shrink-0 flex-col items-center justify-center rounded-2xl border bg-card py-2 shadow-soft sm:w-[72px]', days === 0 && scheduled && 'border-primary bg-primary text-primary-foreground')}>
        <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">{d.toLocaleDateString('en-IN', { month: 'short' })}</span>
        <span className="font-display text-2xl font-bold leading-none tabular">{d.getDate()}</span>
        <span className="text-[10px] opacity-70">{d.toLocaleDateString('en-IN', { weekday: 'short' })}</span>
      </div>
      <Card className={cn('min-w-0 flex-1 transition-shadow hover:shadow-lift', !scheduled && 'opacity-75')}>
        <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <Icon className="h-4 w-4" />
              </span>
              <p className={cn('font-semibold', e.status === 'cancelled' && 'line-through')}>{e.title}</p>
              {!scheduled && <StatusBadge status={e.status} />}
              {remindingNow && (
                <span className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-2 py-0.5 text-[11px] font-semibold text-primary">
                  <BellRing className="h-3 w-3" /> Reminding now
                </span>
              )}
            </div>
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              <span>{EVENT_KIND_LABEL[e.kind]}</span>
              {e.start_time && (
                <span className="inline-flex items-center gap-1">
                  <Clock className="h-3 w-3" /> {formatTime(e.start_time)}
                </span>
              )}
              {e.location && (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="h-3 w-3" /> {e.location}
                </span>
              )}
              {scheduled && (
                <span className="inline-flex items-center gap-1">
                  <BellPlus className="h-3 w-3" /> {e.remind_days_before === 0 ? 'Reminds on the day' : `Reminds ${e.remind_days_before} day${e.remind_days_before === 1 ? '' : 's'} before`}
                </span>
              )}
              {e.carried_from && <span title="Carried over from last year with the date moved">From last year</span>}
            </p>
            {e.notes && <p className="text-sm text-muted-foreground">{e.notes}</p>}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {scheduled && <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold tabular', days <= 1 && days >= 0 ? 'bg-primary text-primary-foreground' : 'bg-muted')}>{whenLabel(days)}</span>}
            {canManage && (
              <>
                {scheduled && days <= 0 && (
                  <Button size="sm" variant="outline" onClick={() => onStatus('done')}>
                    <CheckCircle2 /> Done
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={onEdit} aria-label={`Edit ${e.title}`}>
                  <Pencil />
                </Button>
                {scheduled ? (
                  <Button size="sm" variant="ghost" onClick={() => onStatus('cancelled')} aria-label={`Cancel ${e.title}`}>
                    <Ban />
                  </Button>
                ) : (
                  <Button size="sm" variant="ghost" onClick={() => onStatus('scheduled')}>
                    Reschedule
                  </Button>
                )}
              </>
            )}
          </div>
        </CardContent>
      </Card>
    </motion.li>
  )
}

function NotificationPrompt() {
  const [permission, setPermission] = useState(() => (notificationsSupported() ? Notification.permission : 'denied'))
  if (permission !== 'default') return null
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-wrap items-center gap-3 rounded-2xl border bg-card p-4 shadow-soft">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
        <BellRing className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1 text-sm">
        <p className="font-semibold">Get reminders on this device</p>
        <p className="text-muted-foreground">We'll pop up a notification when an event is near, whenever the app is open. For reminders with the app closed, use "Add to phone calendar".</p>
      </div>
      <Button
        size="sm"
        onClick={async () => {
          const result = await Notification.requestPermission()
          setPermission(result)
          if (result === 'granted') toast.success('Reminders turned on for this device')
        }}
      >
        Turn on
      </Button>
    </motion.div>
  )
}

const schema = z.object({
  title: z.string().trim().min(2, 'Enter a title').max(120),
  kind: z.enum(['pooja', 'procession', 'auction', 'meeting', 'immersion', 'cultural', 'collection', 'other']),
  event_date: z.string().min(1, 'Choose a date'),
  start_time: z.string().optional(),
  location: z.string().trim().max(200).optional(),
  notes: z.string().trim().max(500).optional(),
  remind_days_before: z.coerce.number().int().min(0, '0–60 days').max(60, '0–60 days'),
})
type Values = z.infer<typeof schema>

function EventDialog({ event, onClose, onSaved, defaultDate }: { event: FestivalEvent | 'new' | null; onClose: () => void; onSaved: () => void; defaultDate: string }) {
  const isNew = event === 'new'
  const form = useForm<Values>({ resolver: zodResolver(schema) })
  const { errors, isSubmitting } = form.formState

  useEffect(() => {
    if (!event) return
    form.reset(
      isNew
        ? { title: '', kind: 'pooja', event_date: defaultDate, start_time: '', location: '', notes: '', remind_days_before: 1 }
        : {
            title: event.title,
            kind: event.kind,
            event_date: event.event_date,
            start_time: event.start_time?.slice(0, 5) ?? '',
            location: event.location ?? '',
            notes: event.notes ?? '',
            remind_days_before: event.remind_days_before,
          },
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [event])

  const submit = form.handleSubmit(async (v) => {
    const body = { ...v, start_time: v.start_time || null, location: v.location || null, notes: v.notes || null }
    try {
      if (isNew) await eventService.create(body)
      else await eventService.update((event as FestivalEvent).id, body)
      toast.success(isNew ? 'Event added' : 'Event updated', { description: `Reminder ${v.remind_days_before === 0 ? 'on the day' : `${v.remind_days_before} day${v.remind_days_before === 1 ? '' : 's'} before`}.` })
      notifyDataChanged()
      onSaved()
      onClose()
    } catch (e) {
      toast.error(errorMessage(e))
    }
  })

  return (
    <Dialog
      open={!!event}
      onOpenChange={(o) => !o && onClose()}
      title={isNew ? 'Add event' : 'Edit event'}
      description="Next year's festival gets this event too, with the date moved."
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
        <Field label="Title" htmlFor="ev-title" required error={errors.title?.message} className="sm:col-span-2">
          <Input id="ev-title" autoFocus placeholder="e.g. Ganesh pratishtapana" {...form.register('title')} />
        </Field>
        <Field label="Type" htmlFor="ev-kind">
          <Controller
            control={form.control}
            name="kind"
            render={({ field }) => (
              <Select
                id="ev-kind"
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                options={Object.entries(EVENT_KIND_LABEL).map(([value, label]) => ({ value: value as Values['kind'], label, icon: EVENT_ICON[value as keyof typeof EVENT_ICON] }))}
              />
            )}
          />
        </Field>
        <Field label="Remind before (days)" htmlFor="ev-remind" error={errors.remind_days_before?.message} hint="0 = on the day">
          <Input id="ev-remind" type="number" min={0} max={60} {...form.register('remind_days_before')} />
        </Field>
        <Field label="Date" htmlFor="ev-date" required error={errors.event_date?.message}>
          <Controller control={form.control} name="event_date" render={({ field }) => <DatePicker id="ev-date" value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
        </Field>
        <Field label="Time" htmlFor="ev-time">
          <Input id="ev-time" type="time" {...form.register('start_time')} />
        </Field>
        <Field label="Place" htmlFor="ev-loc" className="sm:col-span-2">
          <Input id="ev-loc" placeholder="e.g. Mandapam" {...form.register('location')} />
        </Field>
        <Field label="Notes" htmlFor="ev-notes" className="sm:col-span-2">
          <Textarea id="ev-notes" {...form.register('notes')} />
        </Field>
      </form>
    </Dialog>
  )
}
