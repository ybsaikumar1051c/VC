import { useId } from 'react'
import { motion } from 'framer-motion'
import { getLang } from '@/i18n/language'
import { cn } from '@/lib/utils'

const TE = getLang() === 'te'

/** Brand mark: an open account book with a ₹ on a saffron tile ("Chanda Book"). */
export function LogoMark({ className, animated = false }: { className?: string; animated?: boolean }) {
  // Unique gradient ids: a duplicate id inside a hidden copy (e.g. the desktop sidebar) would blank this one.
  const uid = useId().replace(/:/g, '')
  const tile = `cb-tile-${uid}`
  const page = `cb-page-${uid}`
  return (
    <motion.svg
      viewBox="0 0 48 48"
      className={cn('h-9 w-9', className)}
      aria-hidden
      whileHover={animated ? { rotate: [0, -8, 8, 0], transition: { duration: 0.6 } } : undefined}
    >
      <defs>
        <linearGradient id={tile} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fb923c" />
          <stop offset="0.6" stopColor="#ea580c" />
          <stop offset="1" stopColor="#9f1239" />
        </linearGradient>
        <linearGradient id={page} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fffbf5" />
          <stop offset="1" stopColor="#fed7aa" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill={`url(#${tile})`} />
      {BOOK.map((d, i) => (
        <path key={i} d={d} fill={`url(#${page})`} />
      ))}
      <path d={LINES} stroke="#ea580c" strokeWidth="1.5" strokeLinecap="round" fill="none" opacity=".45" />
      <path d={RUPEE} stroke="#c2410c" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path d="M24 15.5v21" stroke="#9a3412" strokeWidth="1" opacity=".35" />
    </motion.svg>
  )
}

/** Shared with public/logo.svg. */
const BOOK = [
  'M8.5 14.5c5-1.6 10.2-1.3 15 1.3v21.5c-4.8-2.4-10-2.7-15-1.2Z',
  'M39.5 14.5c-5-1.6-10.2-1.3-15 1.3v21.5c4.8-2.4 10-2.7 15-1.2Z',
]
const LINES = 'M11.5 20.5h8.5M11.5 24.5h8.5M11.5 28.5h6'
const RUPEE = 'M28 19.5h8M28 23h8M29.8 19.5h1.7a3.5 3.5 0 0 1 0 7h-2.4l5.6 6.5'

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <LogoMark animated />
      {!compact && (
        <div className="leading-tight" data-no-translate>
          <div className="font-display text-[17px] font-semibold tracking-tight">{TE ? 'చందా' : 'Chanda'}</div>
          <div className="-mt-0.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">{TE ? 'బుక్' : 'Book'}</div>
        </div>
      )}
    </div>
  )
}
