import { useMemo, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, BarChart3, CalendarRange, FileDown, Repeat2, Table2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { toast } from 'sonner'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { AnimatedAmount, Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { useChartColors } from '@/components/dashboard/chartTheme'
import { DeltaBadge, yearDelta } from '@/components/dashboard/SummaryCard'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Avatar } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { useFetch } from '@/hooks/useFetch'
import { downloadReport, pdfMoney } from '@/lib/pdf'
import { errorMessage } from '@/services/api'
import { donorService } from '@/services/donorService'
import { reportService, type YearComparison } from '@/services/reportService'
import { formatCompactINR, formatINR } from '@/utils/currency'

/** One blue hue, light → dark: older years lighter, the current year darkest (validated ordinal ramp). */
const YEAR_RAMP = ['#84b9f3', '#519ced', '#2370cd', '#1757ac']
const yearColors = (n: number) =>
  n <= 1 ? [YEAR_RAMP[3]] : Array.from({ length: n }, (_, i) => YEAR_RAMP[Math.round((i * (YEAR_RAMP.length - 1)) / (n - 1))])

const income = (y: YearComparison) => y.collections_paise + y.auctions_paise

export default function CompareYears() {
  const { festival, can } = useAuth()
  const { data, loading, error, reload } = useFetch(() => reportService.comparison(), [])
  const years = data ?? []
  const cur = years.find((y) => y.is_current) ?? years[years.length - 1]
  const prev = cur ? years[years.indexOf(cur) - 1] : undefined

  async function exportPdf() {
    if (!festival || years.length < 2) return
    try {
      await downloadReport({
        title: 'Year-over-year comparison',
        festival,
        subtitle: years.map((y) => y.year).join(' · '),
        summary: [
          [`Chandha ${cur.year}`, pdfMoney(cur.collections_paise)],
          [`Chandha ${prev!.year}`, pdfMoney(prev!.collections_paise)],
          [`Expenses ${cur.year}`, pdfMoney(cur.expenses_paise)],
          [`Expenses ${prev!.year}`, pdfMoney(prev!.expenses_paise)],
        ],
        sections: [
          {
            title: 'Totals by year',
            columns: ['Year', 'Opening', 'Chandha', 'Auctions', 'Expenses', 'Balance', 'Givers'],
            numeric: [1, 2, 3, 4, 5, 6],
            rows: years.map((y) => [y.year, pdfMoney(y.opening_paise), pdfMoney(y.collections_paise), pdfMoney(y.auctions_paise), pdfMoney(y.expenses_paise), pdfMoney(y.balance_paise), y.giver_count]),
          },
          {
            title: 'Paid expenses by category',
            columns: ['Category', ...years.map((y) => String(y.year))],
            numeric: years.map((_, i) => i + 1),
            rows: categoryNames(years).map((c) => [c, ...years.map((y) => pdfMoney(y.by_category[c] ?? 0))]),
          },
        ],
        filename: 'year-comparison.pdf',
      })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Page>
      <PageHeader
        backTo="/reports"
        title="Compare years"
        description={years.length > 1 ? `${festival?.name} against earlier years of the same festival.` : undefined}
        actions={can('reports.export') && years.length > 1 && <Button variant="outline" onClick={exportPdf}><FileDown /> Export PDF</Button>}
      />
      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <CardsSkeleton />
      ) : !cur || !prev ? (
        <Card>
          <EmptyState
            icon={CalendarRange}
            title="Nothing to compare yet"
            description="This festival isn't linked to an earlier year. When the festival comes round again, use “Start next year” in Settings to carry donors, the committee and the balance forward, or link an earlier festival you already created."
            action={
              can('settings.manage') && (
                <Button asChild>
                  <Link to="/settings/festival">Open festival settings <ArrowRight /></Link>
                </Button>
              )
            }
          />
        </Card>
      ) : (
        <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: 'Chandha', v: cur.collections_paise, p: prev.collections_paise, up: true },
              { label: 'Auctions', v: cur.auctions_paise, p: prev.auctions_paise, up: true },
              { label: 'Expenses paid', v: cur.expenses_paise, p: prev.expenses_paise, up: false },
              { label: 'Closing balance', v: cur.balance_paise, p: prev.balance_paise, up: true },
            ].map((s) => {
              const delta = yearDelta(s.v, s.p, String(prev.year), s.up)
              return (
                <motion.div key={s.label} variants={riseIn}>
                  <Card className="h-full p-4">
                    <p className="text-xs font-medium text-muted-foreground">{s.label} {cur.year}</p>
                    <p className="text-xl font-bold"><AnimatedAmount paise={s.v} /></p>
                    <p className="mt-0.5 text-xs text-muted-foreground tabular">{prev.year}: {formatINR(s.p)}</p>
                    {delta && <DeltaBadge delta={delta} />}
                  </Card>
                </motion.div>
              )
            })}
          </div>

          <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
            <motion.div variants={riseIn}>
              <IncomeVsExpenses years={years} />
            </motion.div>
            <motion.div variants={riseIn}>
              <Retention cur={cur} prev={prev} />
            </motion.div>
          </div>

          <motion.div variants={riseIn}>
            <CategoryByYear years={years} />
          </motion.div>

          <motion.div variants={riseIn}>
            <TotalsTable years={years} />
          </motion.div>
        </motion.div>
      )}
    </Page>
  )
}

function ViewToggle({ table, onToggle }: { table: boolean; onToggle: () => void }) {
  return (
    <button
      onClick={onToggle}
      aria-pressed={table}
      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
    >
      {table ? <BarChart3 className="h-3.5 w-3.5" /> : <Table2 className="h-3.5 w-3.5" />}
      {table ? 'Chart view' : 'Table view'}
    </button>
  )
}

function Legend({ items }: { items: { color: string; label: string }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs" role="list" aria-label="Legend">
      {items.map((i) => (
        <span key={i.label} role="listitem" className="flex items-center gap-1.5">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ background: i.color }} />
          <span className="text-muted-foreground">{i.label}</span>
        </span>
      ))}
    </div>
  )
}

function ChartTooltip({ active, payload, label, names }: { active?: boolean; payload?: any[]; label?: string | number; names: Record<string, string> }) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-xl border bg-popover px-3 py-2 text-xs shadow-lift">
      <p className="mb-1 font-semibold">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="flex items-center gap-2">
          <span className="h-2 w-2 rounded-sm" style={{ background: p.color ?? p.fill }} />
          <span className="text-muted-foreground">{names[p.dataKey] ?? p.dataKey}</span>
          <span className="ml-auto pl-3 font-semibold tabular">{formatINR(Number(p.value) * 100)}</span>
        </p>
      ))}
    </div>
  )
}

function IncomeVsExpenses({ years }: { years: YearComparison[] }) {
  const c = useChartColors()
  const [table, setTable] = useState(false)
  const rows = years.map((y) => ({ year: String(y.year), income: income(y) / 100, expenses: y.expenses_paise / 100 }))
  const names = { income: 'Chandha + auctions', expenses: 'Expenses paid' }
  return (
    <Card className="h-full">
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Money in and expenses, by year</CardTitle>
          <CardDescription>Net of reversals; the opening balance is not counted as income</CardDescription>
        </div>
        <ViewToggle table={table} onToggle={() => setTable((t) => !t)} />
      </CardHeader>
      <CardContent>
        <Legend items={[{ color: c.credit, label: names.income }, { color: c.debit, label: names.expenses }]} />
        {table ? (
          <table className="mt-3 w-full text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr><th className="py-1.5 text-left font-medium">Year</th><th className="text-right font-medium">{names.income}</th><th className="text-right font-medium">{names.expenses}</th></tr>
            </thead>
            <tbody>
              {years.map((y) => (
                <tr key={y.festival_id} className="border-t">
                  <td className="py-1.5">{y.year}</td>
                  <td className="text-right tabular">{formatINR(income(y))}</td>
                  <td className="text-right tabular">{formatINR(y.expenses_paise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <div className="mt-3 h-64" role="img" aria-label={years.map((y) => `${y.year}: ${formatINR(income(y))} in, ${formatINR(y.expenses_paise)} spent`).join('; ')}>
            <ResponsiveContainer>
              <BarChart data={rows} margin={{ top: 8, right: 8, left: 0, bottom: 0 }} barGap={2} barCategoryGap="28%">
                <CartesianGrid stroke={c.grid} vertical={false} />
                <XAxis dataKey="year" tick={{ fill: c.axis, fontSize: 12 }} tickLine={false} axisLine={false} />
                <YAxis tickFormatter={(v: number) => formatCompactINR(v * 100)} tick={{ fill: c.axis, fontSize: 11 }} tickLine={false} axisLine={false} width={52} />
                <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={(p) => <ChartTooltip {...(p as any)} names={names} />} />
                <Bar dataKey="income" fill={c.credit} radius={[4, 4, 0, 0]} maxBarSize={44} animationDuration={900} />
                <Bar dataKey="expenses" fill={c.debit} radius={[4, 4, 0, 0]} maxBarSize={44} animationDuration={900} animationBegin={150} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function Retention({ cur, prev }: { cur: YearComparison; prev: YearComparison }) {
  const rate = prev.giver_count ? Math.round((cur.returning_givers / prev.giver_count) * 100) : 0
  const { data: missing } = useFetch(() => donorService.list({ given: 'no', sort: 'last_year', page_size: 6 }), [])
  const owed = (missing?.items ?? []).filter((d) => (d.previous_total_paise ?? 0) > 0)
  return (
    <Card className="h-full">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><Repeat2 className="h-4 w-4 text-primary" /> Returning donors</CardTitle>
        <CardDescription>People who gave in {prev.year} and gave again in {cur.year}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <p className="text-3xl font-bold tabular">{cur.returning_givers}<span className="text-lg font-semibold text-muted-foreground"> of {prev.giver_count}</span></p>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={rate} aria-valuemin={0} aria-valuemax={100} aria-label="Returning donors">
            <motion.div className="h-full rounded-full bg-primary" initial={{ width: 0 }} animate={{ width: `${Math.min(100, rate)}%` }} transition={{ duration: 0.9, ease: 'easeOut' }} />
          </div>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {rate}% have given again · {cur.giver_count} givers this year ({cur.giver_count - cur.returning_givers} new or not linked)
          </p>
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold">Gave last year, not yet this year</p>
          {owed.length ? (
            <ul className="space-y-1.5">
              {owed.map((d) => (
                <li key={d.id} className="flex items-center gap-2 text-sm">
                  <Avatar name={d.full_name} className="h-7 w-7 text-[10px]" />
                  <span className="min-w-0 flex-1 truncate">{d.full_name}</span>
                  <span className="text-xs text-muted-foreground tabular">{formatINR(d.previous_total_paise ?? 0)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Everyone from last year has given again.</p>
          )}
          {owed.length > 0 && (
            <Link to="/donors?given=no&sort=last_year" className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline">
              See all ({missing?.total ?? owed.length} not given yet) <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </CardContent>
    </Card>
  )
}

function categoryNames(years: YearComparison[]) {
  const totals = new Map<string, number>()
  for (const y of years) for (const [k, v] of Object.entries(y.by_category)) totals.set(k, (totals.get(k) ?? 0) + v)
  return [...totals.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k)
}

function CategoryByYear({ years: all }: { years: YearComparison[] }) {
  const c = useChartColors()
  const [table, setTable] = useState(false)
  const years = all.slice(-4)
  const colors = yearColors(years.length)
  const cats = useMemo(() => categoryNames(years), [years])
  const rows = cats.map((name) => ({ name, ...Object.fromEntries(years.map((y) => [`y${y.year}`, (y.by_category[name] ?? 0) / 100])) }))
  const names = Object.fromEntries(years.map((y) => [`y${y.year}`, String(y.year)]))
  return (
    <Card>
      <CardHeader className="flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle>Paid expenses by category, by year</CardTitle>
          <CardDescription>{all.length > 4 ? 'Latest four years · ' : ''}darker bars are more recent years</CardDescription>
        </div>
        <ViewToggle table={table} onToggle={() => setTable((t) => !t)} />
      </CardHeader>
      <CardContent>
        {!cats.length ? (
          <div className="flex h-40 items-center justify-center rounded-xl border border-dashed text-sm text-muted-foreground">No paid expenses in these years</div>
        ) : (
          <>
            <Legend items={years.map((y, i) => ({ color: colors[i], label: String(y.year) }))} />
            {table ? (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr>
                      <th className="py-1.5 text-left font-medium">Category</th>
                      {years.map((y) => <th key={y.year} className="text-right font-medium">{y.year}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {cats.map((name) => (
                      <tr key={name} className="border-t">
                        <td className="py-1.5">{name}</td>
                        {years.map((y) => <td key={y.year} className="text-right tabular">{y.by_category[name] ? formatINR(y.by_category[name]) : '—'}</td>)}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="mt-3" style={{ height: Math.max(220, cats.length * (years.length * 12 + 22)) }} role="img" aria-label="Paid expenses by category for each year">
                <ResponsiveContainer>
                  <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 12, left: 0, bottom: 0 }} barGap={2} barCategoryGap="22%">
                    <CartesianGrid stroke={c.grid} horizontal={false} />
                    <XAxis type="number" tickFormatter={(v: number) => formatCompactINR(v * 100)} tick={{ fill: c.axis, fontSize: 11 }} tickLine={false} axisLine={false} />
                    <YAxis type="category" dataKey="name" tick={{ fill: c.axis, fontSize: 12 }} tickLine={false} axisLine={false} width={128} />
                    <Tooltip cursor={{ fill: c.grid, opacity: 0.5 }} content={(p) => <ChartTooltip {...(p as any)} names={names} />} />
                    {years.map((y, i) => (
                      <Bar key={y.year} dataKey={`y${y.year}`} fill={colors[i]} radius={[0, 4, 4, 0]} maxBarSize={14} animationDuration={900} animationBegin={i * 120} />
                    ))}
                  </BarChart>
                </ResponsiveContainer>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function TotalsTable({ years }: { years: YearComparison[] }) {
  const rows: [string, (y: YearComparison, i: number) => string][] = [
    ['Period', (y) => `${y.start_date.slice(5).split('-').reverse().join('/')} – ${y.end_date.slice(5).split('-').reverse().join('/')}`],
    ['Opening balance', (y) => formatINR(y.opening_paise)],
    ['Chandha', (y) => formatINR(y.collections_paise)],
    ['Auctions', (y) => formatINR(y.auctions_paise)],
    ['Expenses paid', (y) => formatINR(y.expenses_paise)],
    ['Closing balance', (y) => formatINR(y.balance_paise)],
    ['Donors on list', (y) => String(y.donor_count)],
    ['Donors who gave', (y) => String(y.giver_count)],
    ['Gave again from last year', (y, i) => (i === 0 ? '—' : String(y.returning_givers))],
    ['Receipts', (y) => String(y.gift_count)],
    ['Average gift', (y) => (y.gift_count ? formatINR(Math.round(y.collections_paise / y.gift_count / 100) * 100) : '—')],
  ]
  return (
    <Card>
      <CardHeader>
        <CardTitle>All figures by year</CardTitle>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-sm">
          <thead>
            <tr className="text-xs text-muted-foreground">
              <th className="py-2 text-left font-medium" />
              {years.map((y) => (
                <th key={y.festival_id} className={`py-2 text-right font-semibold ${y.is_current ? 'text-foreground' : ''}`}>
                  {y.year}
                  {y.is_current && <span className="ml-1 rounded-full bg-primary/10 px-1.5 py-0.5 text-[10px] text-primary">this year</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, fn]) => (
              <tr key={label} className="border-t">
                <td className="py-2 text-muted-foreground">{label}</td>
                {years.map((y, i) => <td key={y.festival_id} className={`py-2 text-right tabular ${y.is_current ? 'font-semibold' : ''}`}>{fn(y, i)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </CardContent>
    </Card>
  )
}
