import { useState } from 'react'
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { Table2, LineChart as LineIcon } from 'lucide-react'
import { formatCompactINR, formatINR } from '@/utils/currency'
import { formatDate, formatShortDate } from '@/utils/date'
import { useChartColors } from './chartTheme'

interface Point {
  date: string
  credits: number
  debits: number
}

/**
 * 30-day cash flow: money in (credits) vs money out (debits), one shared axis.
 * Legend + hover crosshair tooltip; a table view for screen readers / exact values.
 */
export function CollectionChart({ data, weekly }: { data: Point[]; weekly?: boolean }) {
  const c = useChartColors()
  const [table, setTable] = useState(false)
  const totalIn = data.reduce((s, d) => s + d.credits, 0)
  const totalOut = data.reduce((s, d) => s + d.debits, 0)

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4 text-sm" role="list" aria-label="Legend">
          <LegendDot color={c.credit} label="Money in" value={formatCompactINR(totalIn * 100)} />
          <LegendDot color={c.debit} label="Money out" value={formatCompactINR(totalOut * 100)} />
        </div>
        <button
          onClick={() => setTable((t) => !t)}
          className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-pressed={table}
        >
          {table ? <LineIcon className="h-3.5 w-3.5" /> : <Table2 className="h-3.5 w-3.5" />}
          {table ? 'Chart view' : 'Table view'}
        </button>
      </div>

      {table ? (
        <div className="scrollbar-thin max-h-64 overflow-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-muted text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 text-left font-medium">{weekly ? 'Week of' : 'Date'}</th>
                <th className="px-3 py-2 text-right font-medium">Money in</th>
                <th className="px-3 py-2 text-right font-medium">Money out</th>
              </tr>
            </thead>
            <tbody>
              {data
                .filter((d) => d.credits || d.debits)
                .reverse()
                .map((d) => (
                  <tr key={d.date} className="border-t">
                    <td className="px-3 py-1.5">{formatDate(d.date)}</td>
                    <td className="px-3 py-1.5 text-right tabular">{formatINR(d.credits * 100)}</td>
                    <td className="px-3 py-1.5 text-right tabular">{formatINR(d.debits * 100)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      ) : totalIn + totalOut === 0 ? (
        <div className="flex h-64 flex-col items-center justify-center gap-1 rounded-xl border border-dashed text-center">
          <p className="text-sm font-medium">No money in or out in this period</p>
          <p className="text-xs text-muted-foreground">Verified Chandha, paid auctions and paid expenses appear here.</p>
        </div>
      ) : (
        <div className="h-64 w-full" role="img" aria-label={`Cash flow: ${formatINR(totalIn * 100)} in, ${formatINR(totalOut * 100)} out`}>
          <ResponsiveContainer>
            <AreaChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <defs>
                <linearGradient id="fill-credit" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={c.credit} stopOpacity={0.28} />
                  <stop offset="100%" stopColor={c.credit} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="fill-debit" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={c.debit} stopOpacity={0.22} />
                  <stop offset="100%" stopColor={c.debit} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid stroke={c.grid} strokeDasharray="0" vertical={false} />
              <XAxis
                dataKey="date"
                tickFormatter={formatShortDate}
                tick={{ fill: c.axis, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                interval="preserveStartEnd"
                minTickGap={28}
              />
              <YAxis
                tickFormatter={(v: number) => formatCompactINR(v * 100)}
                tick={{ fill: c.axis, fontSize: 11 }}
                tickLine={false}
                axisLine={false}
                width={52}
              />
              <Tooltip
                cursor={{ stroke: c.axis, strokeWidth: 1, strokeDasharray: '3 3' }}
                content={({ active, payload, label }) =>
                  active && payload?.length ? (
                    <div className="rounded-xl border bg-popover px-3 py-2 text-xs shadow-lift">
                      <p className="mb-1 font-semibold">{weekly ? `Week of ${formatDate(label as string)}` : formatDate(label as string)}</p>
                      {payload.map((p) => (
                        <p key={p.dataKey as string} className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />
                          <span className="text-muted-foreground">{p.dataKey === 'credits' ? 'In' : 'Out'}</span>
                          <span className="ml-auto pl-3 font-semibold tabular">{formatINR(Number(p.value) * 100)}</span>
                        </p>
                      ))}
                    </div>
                  ) : null
                }
              />
              <Area
                type="monotone"
                dataKey="credits"
                stroke={c.credit}
                strokeWidth={2}
                fill="url(#fill-credit)"
                activeDot={{ r: 5, strokeWidth: 2, stroke: c.surface }}
                animationDuration={1200}
              />
              <Area
                type="monotone"
                dataKey="debits"
                stroke={c.debit}
                strokeWidth={2}
                fill="url(#fill-debit)"
                activeDot={{ r: 5, strokeWidth: 2, stroke: c.surface }}
                animationDuration={1200}
                animationBegin={200}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}

function LegendDot({ color, label, value }: { color: string; label: string; value: string }) {
  return (
    <span className="flex items-center gap-2" role="listitem">
      <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} />
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold tabular">{value}</span>
    </span>
  )
}
