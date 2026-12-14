import type { Festival, Membership } from '@/types/user'
import { formatDate, todayISO } from '@/utils/date'

export type YearStatus = 'current' | 'upcoming' | 'running' | 'completed'

export interface FestivalYear {
  festival: Festival
  membership: Membership
  status: YearStatus
  label: string
  description: string
}

export interface FestivalSeries {
  id: string
  name: string
  years: FestivalYear[]
}

/** "Vinayaka Chavithi 2026" → "Vinayaka Chavithi" */
export function seriesName(name: string): string {
  return name.replace(/\s*\b(19|20)\d{2}\b\s*/g, ' ').replace(/\s+/g, ' ').trim() || name
}

export function yearStatus(f: Festival, today = todayISO()): YearStatus {
  if (f.is_active) return 'current'
  if (f.start_date > today) return 'upcoming'
  if (f.end_date < today) return 'completed'
  return 'running'
}

export const YEAR_STATUS_LABEL: Record<YearStatus, string> = {
  current: 'Current',
  upcoming: 'Upcoming',
  running: 'In progress',
  completed: 'Completed',
}

/** Group the user's festivals into series (the same festival, year after year), newest year first. */
export function groupFestivalYears(memberships: Membership[]): FestivalSeries[] {
  const groups = new Map<string, Membership[]>()
  for (const m of memberships) {
    const key = m.festival.series_id ?? m.festival.id
    groups.set(key, [...(groups.get(key) ?? []), m])
  }
  const series = [...groups.entries()].map(([id, ms]) => {
    const sorted = [...ms].sort((a, b) => b.festival.start_date.localeCompare(a.festival.start_date))
    let completedSeen = 0
    const years = sorted.map((m): FestivalYear => {
      const status = yearStatus(m.festival)
      let description: string
      if (status === 'current') description = 'Active festival — manage collections and expenses.'
      else if (status === 'upcoming') description = `Planned — starts ${formatDate(m.festival.start_date)}.`
      else if (status === 'running') description = 'In progress, but not the active festival.'
      else description = completedSeen++ === 0 ? 'View previous collections, expenses and reports.' : 'Historical financial records.'
      return { festival: m.festival, membership: m, status, label: YEAR_STATUS_LABEL[status], description }
    })
    return { id, name: seriesName(sorted[0].festival.name), years }
  })
  // The series holding the active festival first, then by newest year.
  return series.sort(
    (a, b) =>
      Number(b.years.some((y) => y.status === 'current')) - Number(a.years.some((y) => y.status === 'current')) ||
      b.years[0].festival.start_date.localeCompare(a.years[0].festival.start_date),
  )
}

/** The festival that follows `festival` in its series, if the user can see it. */
export function nextYearOf(festival: Festival | null, memberships: Membership[] | undefined): Festival | undefined {
  if (!festival) return undefined
  return memberships?.find((m) => m.festival.previous_festival_id === festival.id)?.festival
}

export function previousYearOf(festival: Festival | null, memberships: Membership[] | undefined): Festival | undefined {
  if (!festival?.previous_festival_id) return undefined
  return memberships?.find((m) => m.festival.id === festival.previous_festival_id)?.festival
}

/** The oldest year of the festival's series the user can see. */
export function oldestYearOf(festival: Festival | null, memberships: Membership[] | undefined): Festival | undefined {
  if (!festival) return undefined
  const series = festival.series_id ?? festival.id
  return memberships
    ?.map((m) => m.festival)
    .filter((f) => (f.series_id ?? f.id) === series)
    .sort((a, b) => a.start_date.localeCompare(b.start_date))[0]
}
