import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { Minus, TrendingDown, TrendingUp, type LucideIcon } from 'lucide-react'
import { Link } from 'react-router-dom'
import { AnimatedAmount, riseIn } from '@/components/common/Motion'
import { cn } from '@/lib/utils'

const TONES = {
  saffron: 'from-orange-500/15 to-amber-400/10 text-orange-600 dark:text-orange-400',
  green: 'from-emerald-500/15 to-teal-400/10 text-emerald-600 dark:text-emerald-400',
  rose: 'from-rose-500/15 to-pink-400/10 text-rose-600 dark:text-rose-400',
  blue: 'from-sky-500/15 to-blue-400/10 text-sky-600 dark:text-sky-400',
  violet: 'from-violet-500/15 to-purple-400/10 text-violet-600 dark:text-violet-400',
} as const

export function SummaryCard({
  label,
  paise,
  icon: Icon,
  tone = 'saffron',
  hint,
  to,
  children,
  delta,
}: {
  label: string
  paise?: number
  icon: LucideIcon
  tone?: keyof typeof TONES
  hint?: ReactNode
  to?: string
  children?: ReactNode
  delta?: YearDelta | null
}) {
  const body = (
    <motion.div
      variants={riseIn}
      whileHover={{ y: -4 }}
      transition={{ type: 'spring', stiffness: 300, damping: 20 }}
      className="group relative h-full overflow-hidden rounded-2xl border bg-card p-4 shadow-soft transition-shadow hover:shadow-lift sm:p-5"
    >
      <div className={cn('absolute -right-8 -top-8 h-24 w-24 rounded-full bg-gradient-to-br opacity-60 blur-2xl transition-opacity group-hover:opacity-100', TONES[tone])} />
      <div className={cn('relative mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br', TONES[tone])}>
        <Icon className="h-5 w-5 transition-transform duration-300 group-hover:scale-110 group-hover:-rotate-6" />
      </div>
      <p className="relative text-xs font-medium text-muted-foreground sm:text-sm">{label}</p>
      {paise !== undefined && (
        <p className="relative mt-1 text-xl font-bold tracking-tight sm:text-2xl">
          <AnimatedAmount paise={paise} />
        </p>
      )}
      {children}
      {hint && <div className="relative mt-1 text-xs text-muted-foreground">{hint}</div>}
      {delta && <DeltaBadge delta={delta} />}
    </motion.div>
  )
  return to ? (
    <Link to={to} className="block h-full rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
      {body}
    </Link>
  ) : (
    body
  )
}

export interface YearDelta {
  current: number
  previous: number
  /** Label for the year compared against, e.g. "2025". */
  against: string
  /** For money in, up is good; for spending, a rise is shown neutrally. */
  upIsGood?: boolean
}

export function yearDelta(current: number, previous: number | undefined | null, against: string | undefined, upIsGood = true): YearDelta | null {
  if (previous == null || !against || previous <= 0) return null
  return { current, previous, against, upIsGood }
}

export function DeltaBadge({ delta, className }: { delta: YearDelta; className?: string }) {
  const pct = Math.round(((delta.current - delta.previous) / delta.previous) * 100)
  const Icon = pct > 0 ? TrendingUp : pct < 0 ? TrendingDown : Minus
  const tone = pct === 0 || delta.upIsGood === false ? 'text-muted-foreground' : pct > 0 ? 'text-success' : 'text-destructive'
  return (
    <p className={cn('relative mt-1.5 flex items-center gap-1 text-xs font-medium', tone, className)} title={`Compared with the whole of ${delta.against}`}>
      <Icon className="h-3.5 w-3.5" aria-hidden />
      <span className="tabular">{pct > 0 ? '+' : ''}{pct}%</span>
      <span className="font-normal text-muted-foreground">vs {delta.against}</span>
    </p>
  )
}
