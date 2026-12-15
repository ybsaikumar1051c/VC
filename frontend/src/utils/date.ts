import { format as fnsFormat, formatDistanceToNowStrict, isValid, parseISO } from 'date-fns'
import { te } from 'date-fns/locale'
import { getLang } from '@/i18n/language'

const locale = getLang() === 'te' ? te : undefined
const format = (d: Date, f: string) => fnsFormat(d, f, { locale })

function toDate(value: string | Date | null | undefined): Date | null {
  if (!value) return null
  const d = typeof value === 'string' ? parseISO(value) : value
  return isValid(d) ? d : null
}

/** "14 Sep 2026" */
export function formatDate(value: string | Date | null | undefined): string {
  const d = toDate(value)
  return d ? format(d, 'd MMM yyyy') : '—'
}

/** "14 Sep, 6:30 PM" */
export function formatDateTime(value: string | Date | null | undefined): string {
  const d = toDate(value)
  return d ? format(d, 'd MMM yyyy, h:mm a') : '—'
}

export function formatShortDate(value: string | Date | null | undefined): string {
  const d = toDate(value)
  return d ? format(d, 'd MMM') : '—'
}

export function timeAgo(value: string | Date | null | undefined): string {
  const d = toDate(value)
  return d ? formatDistanceToNowStrict(d, { locale, addSuffix: true }) : '—'
}

/** Today's date in the committee's timezone (IST), as yyyy-MM-dd. */
export function todayISO(): string {
  const ist = new Date(Date.now() + (330 + new Date().getTimezoneOffset()) * 60_000)
  return format(ist, 'yyyy-MM-dd')
}

export function daysUntil(value: string | null | undefined): number | null {
  const d = toDate(value)
  if (!d) return null
  const today = parseISO(todayISO())
  return Math.round((d.getTime() - today.getTime()) / 86_400_000)
}
