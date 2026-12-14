import { motion } from 'framer-motion'
import { Bar, BarChart, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatCompactINR, formatINR } from '@/utils/currency'
import { useChartColors } from './chartTheme'

interface Row {
  name: string
  amount_paise: number
  budget_paise?: number | null
}

/**
 * Spend by category: one measure, so one hue (magnitude, not identity).
 * Sorted descending, thin bars with rounded data ends, direct value labels.
 */
export function ExpenseChart({ data, height }: { data: Row[]; height?: number }) {
  const c = useChartColors()
  const rows = data.filter((d) => d.amount_paise > 0).map((d) => ({ ...d, rupees: d.amount_paise / 100 }))
  if (!rows.length) return <p className="py-10 text-center text-sm text-muted-foreground">No paid expenses yet.</p>
  const h = height ?? Math.max(160, rows.length * 38)

  return (
    <div style={{ height: h }} className="w-full" role="img" aria-label="Paid expenses by category">
      <ResponsiveContainer>
        <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 64, left: 0, bottom: 0 }} barCategoryGap={10}>
          <XAxis type="number" hide />
          <YAxis
            type="category"
            dataKey="name"
            width={120}
            tick={{ fill: c.axis, fontSize: 12 }}
            tickLine={false}
            axisLine={false}
          />
          <Tooltip
            cursor={{ fill: c.grid, opacity: 0.5 }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <div className="rounded-xl border bg-popover px-3 py-2 text-xs shadow-lift">
                  <p className="font-semibold">{payload[0].payload.name}</p>
                  <p className="tabular">{formatINR(payload[0].payload.amount_paise)} paid</p>
                  {payload[0].payload.budget_paise ? (
                    <p className="text-muted-foreground tabular">Budget {formatINR(payload[0].payload.budget_paise)}</p>
                  ) : null}
                </div>
              ) : null
            }
          />
          <Bar dataKey="rupees" radius={[0, 4, 4, 0]} maxBarSize={18} animationDuration={1000}>
            {rows.map((r) => (
              <Cell key={r.name} fill={c.bar} />
            ))}
            <LabelList
              dataKey="rupees"
              position="right"
              formatter={(v: number) => formatCompactINR(v * 100)}
              style={{ fill: 'hsl(var(--foreground))', fontSize: 12, fontWeight: 600 }}
            />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  )
}

/** Generic single-hue horizontal bar list (used by reports). */
export function BarList({
  rows,
  format = formatINR,
  empty = 'Nothing to show yet.',
}: {
  rows: { label: string; value: number; sub?: string }[]
  format?: (paise: number) => string
  empty?: string
}) {
  const c = useChartColors()
  const max = Math.max(1, ...rows.map((r) => r.value))
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">{empty}</p>
  return (
    <ul className="space-y-3">
      {rows.map((r, i) => (
        <li key={r.label} className="group">
          <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
            <span className="truncate font-medium">{r.label}</span>
            <span className="shrink-0 font-semibold tabular">{format(r.value)}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-muted">
            <motion.div
              className="h-full rounded-full group-hover:brightness-110"
              style={{ background: c.bar }}
              initial={{ width: 0 }}
              animate={{ width: `${(r.value / max) * 100}%` }}
              transition={{ duration: 0.9, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
            />
          </div>
          {r.sub && <p className="mt-0.5 text-xs text-muted-foreground">{r.sub}</p>}
        </li>
      ))}
    </ul>
  )
}
