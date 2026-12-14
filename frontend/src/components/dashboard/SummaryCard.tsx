import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import type { LucideIcon } from 'lucide-react'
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
}: {
  label: string
  paise?: number
  icon: LucideIcon
  tone?: keyof typeof TONES
  hint?: ReactNode
  to?: string
  children?: ReactNode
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
