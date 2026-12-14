import type { FestivalEvent } from '@/types/event'
import type { Festival } from '@/types/user'

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1')
const compactDate = (d: string) => d.replace(/-/g, '')
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)
const stamp = () => new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

function vevent(uid: string, title: string, date: string, time: string | null, location: string | null, notes: string | null, remindDays: number) {
  const lines = ['BEGIN:VEVENT', `UID:${uid}@vinayaka-finance`, `DTSTAMP:${stamp()}`, `SUMMARY:${esc(title)}`]
  if (time) {
    const [h, m] = time.split(':')
    const start = `${compactDate(date)}T${h}${m}00`
    const endH = String(Math.min(23, Number(h) + 2)).padStart(2, '0')
    lines.push(`DTSTART;TZID=Asia/Kolkata:${start}`, `DTEND;TZID=Asia/Kolkata:${compactDate(date)}T${endH}${m}00`)
  } else {
    lines.push(`DTSTART;VALUE=DATE:${compactDate(date)}`, `DTEND;VALUE=DATE:${compactDate(nextDay(date))}`)
  }
  if (location) lines.push(`LOCATION:${esc(location)}`)
  if (notes) lines.push(`DESCRIPTION:${esc(notes)}`)
  // Phone calendars ring the alarm: N days before, or 1 hour before a same-day reminder.
  const trigger = remindDays > 0 ? `-P${remindDays}D` : time ? '-PT1H' : '-PT0M'
  lines.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(title)}`, `TRIGGER:${trigger}`, 'END:VALARM', 'END:VEVENT')
  return lines
}

/** A calendar file (.ics) with alarms, so reminders also ring on phones without the app open. */
export function buildICS(events: FestivalEvent[], festival: Festival | null): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Vinayaka Finance//Festival events//EN', 'CALSCALE:GREGORIAN', `X-WR-CALNAME:${esc(festival?.name ?? 'Festival')}`]
  if (festival?.festival_date && !events.some((e) => e.event_date === festival.festival_date && e.kind === 'pooja'))
    lines.push(...vevent(`festival-${festival.id}`, festival.name, festival.festival_date, null, festival.location, null, 3))
  for (const e of events.filter((x) => x.status !== 'cancelled'))
    lines.push(...vevent(e.id, `${e.title}${festival ? ` — ${festival.name}` : ''}`, e.event_date, e.start_time, e.location, e.notes, e.remind_days_before))
  lines.push('END:VCALENDAR')
  return lines.join('\r\n')
}

export function downloadICS(events: FestivalEvent[], festival: Festival | null, fileName = 'festival-events.ics') {
  const blob = new Blob([buildICS(events, festival)], { type: 'text/calendar;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
