import type { Direction } from '@/types/transaction'

/** Balance = credits − debits, always derived from ledger entries. */
export function ledgerBalance(entries: { direction: Direction; amount_paise: number }[]) {
  let credits = 0
  let debits = 0
  for (const e of entries) {
    if (e.direction === 'credit') credits += e.amount_paise
    else debits += e.amount_paise
  }
  return { credits_paise: credits, debits_paise: debits, balance_paise: credits - debits }
}

export function percent(part: number, whole: number): number {
  if (!whole) return 0
  return Math.round((part / whole) * 1000) / 10
}

/** Fill gaps so a daily series has one point per day (for smooth charts). */
export function fillDailySeries<T extends { date: string }>(rows: T[], days: number, make: (date: string) => T, endDate?: string | null): T[] {
  const byDate = new Map(rows.map((r) => [r.date.slice(0, 10), r]))
  const out: T[] = []
  const end = endDate ? new Date(`${endDate.slice(0, 10)}T00:00:00`) : new Date()
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(end.getFullYear(), end.getMonth(), end.getDate() - i)
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    out.push(byDate.get(key) ?? make(key))
  }
  return out
}

/** Last day of the dashboard's 30-day window: today, or the festival's last day once it has ended. */
export function seriesEndDate(festivalEnd: string | null | undefined): string | null {
  if (!festivalEnd) return null
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  return festivalEnd < today ? festivalEnd : null
}

/** Running balance over a chronological list of entries. */
export function runningBalance<T extends { direction: Direction; amount_paise: number }>(entries: T[]): (T & { running_paise: number })[] {
  let running = 0
  return entries.map((e) => {
    running += e.direction === 'credit' ? e.amount_paise : -e.amount_paise
    return { ...e, running_paise: running }
  })
}

export function initials(name: string | null | undefined): string {
  if (!name) return '?'
  const parts = name.trim().split(/\s+/)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase()
}

export function newIdempotencyKey(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}
