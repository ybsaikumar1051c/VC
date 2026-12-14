import { useEffect, useMemo } from 'react'
import { useAuth } from '@/hooks/useAuth'
import { useFetch } from '@/hooks/useFetch'
import { nextYearOf } from '@/lib/festivalYears'
import { eventService } from '@/services/eventService'
import type { EventKind, FestivalEvent } from '@/types/event'
import type { Festival } from '@/types/user'
import { daysUntil, formatDate, todayISO } from '@/utils/date'

export interface Reminder {
  id: string
  title: string
  detail: string
  date: string
  daysLeft: number
  kind: EventKind | 'festival' | 'next_year'
  to: string
}

export const EVENT_KIND_LABEL: Record<EventKind, string> = {
  pooja: 'Pooja',
  procession: 'Procession',
  auction: 'Auction',
  meeting: 'Meeting',
  immersion: 'Immersion',
  cultural: 'Cultural',
  collection: 'Collection drive',
  other: 'Other',
}

export function whenLabel(days: number): string {
  if (days === 0) return 'Today'
  if (days === 1) return 'Tomorrow'
  if (days < 0) return `${-days} day${days === -1 ? '' : 's'} ago`
  return `In ${days} days`
}

export function formatTime(t: string | null | undefined): string {
  if (!t) return ''
  const [h, m] = t.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** Reminders that are due now: events inside their reminder window, Chavithi week, and "start next year". */
export function dueReminders(events: FestivalEvent[], festival: Festival | null, opts: { hasNextYear: boolean; canManage: boolean }): Reminder[] {
  const out: Reminder[] = []
  for (const e of events) {
    if (e.status !== 'scheduled') continue
    const days = daysUntil(e.event_date)
    if (days === null || days < 0 || days > e.remind_days_before) continue
    out.push({
      id: `event:${e.id}`,
      title: e.title,
      detail: [whenLabel(days), formatTime(e.start_time), e.location].filter(Boolean).join(' · '),
      date: e.event_date,
      daysLeft: days,
      kind: e.kind,
      to: '/events',
    })
  }
  if (festival?.festival_date) {
    const days = daysUntil(festival.festival_date)
    if (days !== null && days >= 0 && days <= 7 && !events.some((e) => e.event_date === festival.festival_date && e.kind === 'pooja'))
      out.push({ id: `festival:${festival.id}`, title: days === 0 ? 'Festival day today' : 'Festival day is near', detail: `${whenLabel(days)} · ${formatDate(festival.festival_date)}`, date: festival.festival_date, daysLeft: days, kind: 'festival', to: '/events' })
  }
  if (festival && opts.canManage && !opts.hasNextYear && festival.end_date < todayISO())
    out.push({ id: `next:${festival.id}`, title: `Start ${festival.year + 1}`, detail: `${festival.name} has ended. Carry donors, committee and balance forward in one step.`, date: festival.end_date, daysLeft: 0, kind: 'next_year', to: '/settings/festival?next=1' })
  return out.sort((a, b) => a.daysLeft - b.daysLeft)
}

const notifiedKey = (id: string) => `vf-notified:${id}:${todayISO()}`

/** Upcoming events and the reminders due now. Shows each due reminder once a day as a browser notification when allowed. */
export function useReminders() {
  const { festival, me, can } = useAuth()
  const { data: events, reload } = useFetch(() => eventService.list('upcoming'), [festival?.id], { enabled: !!festival })
  const hasNextYear = !!nextYearOf(festival, me?.memberships)
  const reminders = useMemo(
    () => dueReminders(events ?? [], festival, { hasNextYear, canManage: can('settings.manage') }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [events, festival, hasNextYear],
  )

  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    for (const r of reminders) {
      if (localStorage.getItem(notifiedKey(r.id))) continue
      try {
        new Notification(r.title, { body: r.detail, tag: r.id, icon: '/logo.svg' })
        localStorage.setItem(notifiedKey(r.id), '1')
      } catch {
        /* some mobile browsers only allow notifications from a service worker */
      }
    }
  }, [reminders])

  return { events: events ?? [], reminders, reload }
}

export function notificationsSupported() {
  return typeof Notification !== 'undefined'
}
