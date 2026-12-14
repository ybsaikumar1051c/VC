import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, BarChart3, CalendarDays, Clock, Handshake, MapPin, Table2, Trophy } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { EVENT_ICON } from '@/lib/eventIcons'
import { formatTime, whenLabel } from '@/lib/reminders'
import { cn } from '@/lib/utils'
import type { YearComparison } from '@/services/reportService'
import type { FestivalEvent } from '@/types/event'
import { formatCompactINR, formatINR } from '@/utils/currency'
import { daysUntil, formatShortDate } from '@/utils/date'
import { useChartColors, yearColors } from './chartTheme'

const collected = (y: YearComparison) => y.collections_paise + y.auctions_paise

/** Chandha + auction income for every year of this festival (one series, coloured by year). */
export function CollectedByYear({ years }: { years: YearComparison[] }) {
  const c = useChartColors()
  const [table, setTable] = useState(false)
  const colors = yearColors(years.length)
  const rows = years.map((y) => ({ year: String(y.year), amount: collected(y) / 100, y }))
  return (
    <Card className="h-full">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-primary" /> Collected every year
          </CardTitle>
          <CardDescription>Chandha + laddu auctions received, net of reversals</CardDescription>
        </div>
        <div className="flex gap-1">
          <Button variant="ghost" size="sm" onClick={() => setTable((t) => !t)} aria-label={table ? 'Show chart' : 'Show table'}>
            {table ? <BarChart3 /> : <Table2 />}
          </Button>
          <Button asChild variant="ghost" size="sm">
            <Link to="/reports/compare">
              Compare <ArrowRight />
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent>
        {table ? (
          <table className="w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr>
                <th className="py-1.5 text-left font-medium">Year</th>
                <th className="text-right font-medium">Chandha</th>
                <th className="text-right font-medium">Auctions</th>
                <th className="text-right font-medium">Total</th>
                <th className="hidden text-right font-medium sm:table-cell">Givers</th>
              </tr>
            </thead>
            <tbody>
              {[...years].reverse().map((y) => (
                <tr key={y.festival_id} className={cn('border-t', y.is_current && 'font-semibold')}>
                  <td className="py-1.5">{y.year}</td>
                  <td className="text-right tabular">{formatINR(y.collections_paise)}</td>
                  <td className="text-right tabular">{formatINR(y.auctions_paise)}</td>
                  <td className="text-right tabular">{formatINR(collected(y))}</td>
                  <td className="hidden text-right tabular sm:table-cell">{y.giver_count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="h-56" role="img" aria-label={years.map((y) => `${y.year}: ${formatINR(collected(y))}`).join('; ')}>
            <ResponsiveContainer>
              <BarChart data={rows} margin={{ top: 22, right: 8, left: 0, bottom: 0 }} barCategoryGap="30%">
                <CartesianGrid stroke={c.grid} vertical={false} />
                <XAxis dataKey="year" tick={{ fill: c.axis, fontSize: 12 }} tickLine={false} axisLine={false} />
                <YAxis tickFormatter={(v: number) => formatCompactINR(v * 100)} tick={{ fill: c.axis, fontSize: 11 }} tickLine={false} axisLine={false} width={52} />
                <Tooltip
                  cursor={{ fill: c.grid, opacity: 0.5 }}
                  content={({ active, payload }) => {
                    const y = active && payload?.[0] ? (payload[0].payload as { y: YearComparison }).y : null
                    if (!y) return null
                    return (
                      <div className="rounded-xl border bg-popover px-3 py-2 text-xs shadow-lift">
                        <p className="mb-1 font-semibold">{y.name}</p>
                        <p className="flex justify-between gap-4"><span className="text-muted-foreground">Chandha</span><span className="tabular">{formatINR(y.collections_paise)}</span></p>
                        <p className="flex justify-between gap-4"><span className="text-muted-foreground">Auctions</span><span className="tabular">{formatINR(y.auctions_paise)}</span></p>
                        <p className="mt-1 flex justify-between gap-4 border-t pt-1 font-semibold"><span>Total</span><span className="tabular">{formatINR(collected(y))}</span></p>
                        <p className="text-muted-foreground">{y.giver_count} givers</p>
                      </div>
                    )
                  }}
                />
                <Bar dataKey="amount" radius={[4, 4, 0, 0]} maxBarSize={56} animationDuration={900}>
                  {rows.map((r, i) => (
                    <Cell key={r.year} fill={colors[i]} />
                  ))}
                  <LabelList dataKey="amount" position="top" formatter={(v: number) => formatCompactINR(v * 100)} style={{ fill: c.axis, fontSize: 11, fontWeight: 600 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

/** Laddu auction winners of every year, newest first. */
export function LadduWinners({ years }: { years: YearComparison[] }) {
  const withWinners = [...years].reverse().filter((y) => y.winners?.length)
  return (
    <Card className="h-full">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-primary" /> Laddu winners
          </CardTitle>
          <CardDescription>Every year's auction winners</CardDescription>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link to="/auction/winners">
            All <ArrowRight />
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        {withWinners.length ? (
          <ol className="space-y-4">
            {withWinners.slice(0, 4).map((y) => (
              <li key={y.festival_id}>
                <p className="mb-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">{y.year}{y.is_current && ' · this year'}</p>
                <ul className="space-y-1.5">
                  {y.winners!.slice(0, 3).map((w) => {
                    const name = y.is_current && w.donor_id ? (
                      <Link to={`/donors/${w.donor_id}`} className="hover:text-primary hover:underline">{w.winner_name}</Link>
                    ) : (
                      w.winner_name
                    )
                    return (
                      <li key={w.auction_id} className="flex items-center gap-3 rounded-xl border bg-background/50 px-3 py-2">
                        <span aria-hidden className="text-lg">🏆</span>
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{name}</p>
                          <p className="truncate text-xs text-muted-foreground">{w.item_name}</p>
                        </div>
                        <div className="text-right">
                          <p className="text-sm font-bold tabular">{formatINR(w.amount_paise)}</p>
                          {w.status !== 'paid' && <StatusBadge status={w.status} />}
                        </div>
                      </li>
                    )
                  })}
                </ul>
              </li>
            ))}
          </ol>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">No laddu auction has a winner yet.</p>
        )}
      </CardContent>
    </Card>
  )
}

/** This year's sponsor names and what they sponsor. */
export function SponsorsCard({ year, lastYear }: { year?: YearComparison; lastYear?: YearComparison }) {
  const sponsors = year?.sponsors ?? []
  const toConfirm = sponsors.filter((s) => s.status === 'pledged').length
  return (
    <Card className="h-full">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            <Handshake className="h-4 w-4 text-primary" /> Sponsors
          </CardTitle>
          <CardDescription>
            {sponsors.length
              ? `${sponsors.length} this year${toConfirm ? ` · ${toConfirm} to confirm` : ''}${lastYear?.sponsor_count ? ` · ${lastYear.sponsor_count} last year` : ''}`
              : 'Who sponsors the idol, prasadam, lighting…'}
          </CardDescription>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link to="/sponsors">
            All <ArrowRight />
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        {sponsors.length ? (
          <motion.ul initial="hidden" animate="show" className="space-y-1.5">
            {sponsors.slice(0, 6).map((s, i) => (
              <li key={`${s.sponsor_name}-${s.item}-${i}`} className="flex items-center gap-3 rounded-xl border bg-background/50 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{s.sponsor_name}</p>
                  <p className="truncate text-xs text-muted-foreground">{s.item}</p>
                </div>
                <StatusBadge status={s.status} />
              </li>
            ))}
            {sponsors.length > 6 && <li className="pt-1 text-center text-xs text-muted-foreground">+{sponsors.length - 6} more</li>}
          </motion.ul>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">No sponsors recorded this year.</p>
        )}
      </CardContent>
    </Card>
  )
}

/** The next few scheduled events with a countdown. */
export function UpcomingEvents({ events, festivalDate }: { events: FestivalEvent[]; festivalDate?: string | null }) {
  const next = events.slice(0, 4)
  return (
    <Card className="h-full">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-primary" /> Upcoming events
          </CardTitle>
          <CardDescription>{festivalDate ? `Festival day ${formatShortDate(festivalDate)}` : 'Poojas, auction, procession'}</CardDescription>
        </div>
        <Button asChild variant="ghost" size="sm">
          <Link to="/events">
            All <ArrowRight />
          </Link>
        </Button>
      </CardHeader>
      <CardContent>
        {next.length ? (
          <ul className="space-y-1.5">
            {next.map((e) => {
              const Icon = EVENT_ICON[e.kind]
              const days = daysUntil(e.event_date) ?? 0
              const due = days <= e.remind_days_before
              return (
                <li key={e.id} className="flex items-center gap-3 rounded-xl border bg-background/50 px-3 py-2">
                  <span className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg', due ? 'bg-primary text-primary-foreground' : 'bg-primary/10 text-primary')}>
                    <Icon className="h-4 w-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{e.title}</p>
                    <p className="flex items-center gap-2 truncate text-xs text-muted-foreground">
                      {formatShortDate(e.event_date)}
                      {e.start_time && (
                        <span className="inline-flex items-center gap-0.5">
                          <Clock className="h-3 w-3" /> {formatTime(e.start_time)}
                        </span>
                      )}
                      {e.location && (
                        <span className="inline-flex min-w-0 items-center gap-0.5 truncate">
                          <MapPin className="h-3 w-3 shrink-0" /> {e.location}
                        </span>
                      )}
                    </p>
                  </div>
                  <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold', days <= 1 ? 'bg-primary text-primary-foreground' : 'bg-muted')}>{whenLabel(days)}</span>
                </li>
              )
            })}
          </ul>
        ) : (
          <p className="py-8 text-center text-sm text-muted-foreground">No upcoming events. Add poojas and meetings in Events.</p>
        )}
      </CardContent>
    </Card>
  )
}
