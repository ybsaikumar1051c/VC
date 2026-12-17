import { motion } from 'framer-motion'
import { Bell, BellRing, CalendarDays, CalendarPlus, Check, ChevronDown, History, Plus } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from '@/components/ui/dropdown'
import { useAuth } from '@/hooks/useAuth'
import { groupFestivalYears, nextYearOf, oldestYearOf, yearStatus, YEAR_STATUS_LABEL, type YearStatus } from '@/lib/festivalYears'
import { useReminderReads, useReminders } from '@/lib/reminders'
import { cn } from '@/lib/utils'

export const YEAR_STATUS_STYLE: Record<YearStatus, string> = {
  current: 'bg-primary/15 text-primary',
  upcoming: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  running: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  completed: 'bg-muted text-muted-foreground',
}

export function YearStatusPill({ status, className }: { status: YearStatus; className?: string }) {
  return <span className={cn('rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide', YEAR_STATUS_STYLE[status], className)}>{YEAR_STATUS_LABEL[status]}</span>
}

/** Two separate pickers: which festival (event), then which year of it. */
export function FestivalYearSwitcher() {
  const { me, festival, selectFestival, can } = useAuth()
  const navigate = useNavigate()
  const series = groupFestivalYears(me?.memberships ?? [])
  const current = series.find((s) => s.years.some((y) => y.festival.id === festival?.id))
  const canManage = can('settings.manage')
  const hasNext = !!nextYearOf(festival, me?.memberships)
  const oldest = oldestYearOf(festival, me?.memberships)
  const status = festival ? yearStatus(festival) : null

  // Picking a festival opens its current year (or its newest year).
  const openSeries = (id: string) => {
    const s = series.find((x) => x.id === id)
    const year = s?.years.find((y) => y.status === 'current') ?? s?.years[0]
    if (year) selectFestival(year.festival.id)
  }

  return (
    <div className="flex min-w-0 items-center gap-1 sm:gap-2">
      {/* Festival */}
      <Dropdown>
        <DropdownTrigger asChild>
          <button className="flex min-w-[5.25rem] items-center gap-1 rounded-xl px-1.5 sm:gap-1.5 sm:px-2 py-1.5 text-left transition hover:bg-muted" aria-label="Choose festival">
            <div className="min-w-0">
              <p className="hidden text-[10px] font-bold uppercase tracking-widest text-muted-foreground sm:block">Festival</p>
              <p className="max-w-[9rem] truncate text-sm font-semibold sm:max-w-[16rem]">{current?.name ?? festival?.name ?? 'No festival'}</p>
            </div>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        </DropdownTrigger>
        <DropdownContent align="start" className="max-h-[70vh] w-72 overflow-y-auto">
          <DropdownLabel>Festivals</DropdownLabel>
          {series.map((s) => (
            <DropdownItem key={s.id} onSelect={() => openSeries(s.id)} className="py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{s.name}</p>
                <p className="text-xs text-muted-foreground">
                  {s.years.length} year{s.years.length === 1 ? '' : 's'} · {s.years[s.years.length - 1].festival.year}
                  {s.years.length > 1 && `–${s.years[0].festival.year}`}
                  {s.years.some((y) => y.status === 'current') && ' · Active'}
                </p>
              </div>
              {s.id === current?.id && <Check className="text-primary" />}
            </DropdownItem>
          ))}
          {canManage && (
            <>
              <DropdownSeparator />
              <DropdownItem onSelect={() => navigate('/settings/festival?new=1')}>
                <Plus className="h-4 w-4" /> New festival (different event)
              </DropdownItem>
            </>
          )}
        </DropdownContent>
      </Dropdown>

      <span className="hidden h-8 w-px bg-border sm:block" aria-hidden />

      {/* Year */}
      <Dropdown>
        <DropdownTrigger asChild>
          <button className="flex shrink-0 items-center gap-1 rounded-xl px-1.5 py-1.5 text-left transition hover:bg-muted sm:gap-1.5 sm:px-2" aria-label="Choose year" disabled={!festival}>
            <div>
              <p className="hidden text-[10px] font-bold uppercase tracking-widest text-muted-foreground sm:block">Year</p>
              <p className="flex items-center gap-2 text-sm font-semibold">
                <span className="tabular">{festival?.year ?? '—'}</span>
                {status && <YearStatusPill status={status} className="hidden sm:inline" />}
              </p>
            </div>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </button>
        </DropdownTrigger>
        <DropdownContent align="start" className="max-h-[70vh] w-80 overflow-y-auto">
          <DropdownLabel>{current?.name ?? 'Festival'} · available years</DropdownLabel>
          {current?.years.map((y) => (
            <DropdownItem key={y.festival.id} onSelect={() => selectFestival(y.festival.id)} className="items-start py-2">
              <span className="mt-0.5 w-10 shrink-0 font-display text-base font-bold tabular">{y.festival.year}</span>
              <div className="min-w-0 flex-1">
                <YearStatusPill status={y.status} />
                <p className="mt-1 text-xs leading-snug text-muted-foreground">{y.description}</p>
              </div>
              {y.festival.id === festival?.id && <Check className="mt-1 text-primary" />}
            </DropdownItem>
          ))}
          {canManage && festival && (
            <>
              <DropdownSeparator />
              {!hasNext && (
                <DropdownItem onSelect={() => navigate('/settings/festival?next=1')}>
                  <CalendarPlus className="h-4 w-4" /> Add {festival.year + 1} (carry forward)
                </DropdownItem>
              )}
              {oldest && (
                <DropdownItem onSelect={() => { selectFestival(oldest.id); navigate('/settings/festival?previous=1') }}>
                  <History className="h-4 w-4" /> Add an earlier year ({oldest.year - 1})
                </DropdownItem>
              )}
            </>
          )}
        </DropdownContent>
      </Dropdown>
    </div>
  )
}

/** Bell with the reminders that are due now. */
export function ReminderBell() {
  const { reminders } = useReminders()
  const { unread, isUnread, markRead, markAllRead } = useReminderReads(reminders)
  const navigate = useNavigate()
  const count = unread
  return (
    <Dropdown>
      <DropdownTrigger asChild>
        <button
          className="relative flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground transition hover:bg-muted hover:text-foreground"
          aria-label={count ? `${count} new reminder${count === 1 ? '' : 's'}` : 'Reminders'}
        >
          {count ? (
            <motion.span animate={{ rotate: [0, -14, 12, -8, 6, 0] }} transition={{ duration: 0.9, delay: 0.6 }}>
              <BellRing className="h-5 w-5 text-primary" />
            </motion.span>
          ) : (
            <Bell className="h-5 w-5" />
          )}
          {count > 0 && (
            <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground tabular">{count}</span>
          )}
        </button>
      </DropdownTrigger>
      <DropdownContent className="w-80">
        <div className="flex items-center justify-between pr-1">
          <DropdownLabel>Reminders</DropdownLabel>
          {count > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="rounded-md px-2 py-1 text-xs font-medium text-primary transition hover:bg-primary/10"
            >
              Mark all as read
            </button>
          )}
        </div>
        {reminders.length === 0 ? (
          <p className="px-2 pb-2 text-sm text-muted-foreground">Nothing due. Upcoming events remind you here before they happen.</p>
        ) : (
          reminders.map((r) => {
            const fresh = isUnread(r)
            return (
              <DropdownItem
                key={r.id}
                onSelect={() => {
                  markRead(r)
                  navigate(r.to)
                }}
                className="items-start py-2"
              >
                <span className={cn('mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', fresh ? (r.daysLeft === 0 ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary') : 'bg-muted text-muted-foreground')}>
                  {r.kind === 'next_year' ? <CalendarPlus className="h-4 w-4" /> : <CalendarDays className="h-4 w-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className={cn('font-medium', !fresh && 'text-muted-foreground')}>{r.title}</p>
                  <p className="text-xs text-muted-foreground">{r.detail}</p>
                </div>
                {fresh && <span className="mt-2 h-2 w-2 shrink-0 rounded-full bg-primary" aria-label="New" />}
              </DropdownItem>
            )
          })
        )}
        <DropdownSeparator />
        <DropdownItem onSelect={() => navigate('/events')}>
          <CalendarDays className="h-4 w-4" /> All events & reminders
        </DropdownItem>
      </DropdownContent>
    </Dropdown>
  )
}

/** Shown when the selected year is not the active one, with a quick way back. */
export function YearBanner() {
  const { me, festival, selectFestival } = useAuth()
  if (!festival || festival.is_active) return null
  const active = me?.memberships.find((m) => m.festival.is_active && (m.festival.series_id ?? m.festival.id) === (festival.series_id ?? festival.id))?.festival
  const status = yearStatus(festival)
  return (
    <motion.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border border-dashed bg-muted/40 px-4 py-2.5 text-sm"
    >
      <History className="h-4 w-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1">
        Viewing <span className="font-semibold">{festival.year}</span> <YearStatusPill status={status} className="ml-1 align-middle" />
        <span className="ml-2 text-muted-foreground">
          {status === 'completed' ? 'Past records stay exactly as they were.' : status === 'upcoming' ? 'Planned for later.' : 'Not the active festival.'}
        </span>
      </span>
      {active && (
        <button onClick={() => selectFestival(active.id)} className="rounded-full bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground transition hover:opacity-90">
          {`Go to ${active.year}`}
        </button>
      )}
    </motion.div>
  )
}
