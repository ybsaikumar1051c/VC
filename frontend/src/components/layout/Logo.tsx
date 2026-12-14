import { useId } from 'react'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'

/** Brand mark: a modak (Ganesha's sweet) on a saffron tile. */
export function LogoMark({ className, animated = false }: { className?: string; animated?: boolean }) {
  // Unique gradient ids: a duplicate id inside a hidden copy (e.g. the desktop sidebar) would blank this one.
  const uid = useId().replace(/:/g, '')
  const tile = `vf-tile-${uid}`
  const modak = `vf-modak-${uid}`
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
        <linearGradient id={modak} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff7ed" />
          <stop offset="1" stopColor="#fed7aa" />
        </linearGradient>
      </defs>
      <rect width="48" height="48" rx="13" fill={`url(#${tile})`} />
      <path d="M24 9c2.6 4.4 11 12.7 11 20.3C35 35.4 30 39 24 39s-11-3.6-11-9.7C13 21.7 21.4 13.4 24 9Z" fill={`url(#${modak})`} />
      <path d="M24 12v26M19 17c-1.6 5-2.4 12 0 21M29 17c1.6 5 2.4 12 0 21M15 25c.4 5 1.6 9 4.6 12.6M33 25c-.4 5-1.6 9-4.6 12.6" stroke="#ea580c" strokeWidth="1.4" strokeLinecap="round" fill="none" opacity=".55" />
      <circle cx="24" cy="9.5" r="2" fill="#fde68a" />
    </motion.svg>
  )
}

export function Logo({ className, compact = false }: { className?: string; compact?: boolean }) {
  return (
    <div className={cn('flex items-center gap-2.5', className)}>
      <LogoMark animated />
      {!compact && (
        <div className="leading-tight">
          <div className="font-display text-[17px] font-semibold tracking-tight">Vinayaka</div>
          <div className="-mt-0.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Finance</div>
        </div>
      )}
    </div>
  )
}
