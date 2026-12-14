import { useEffect, useRef, type ReactNode } from 'react'
import { animate, motion, useInView, useMotionValue, useReducedMotion, useTransform, type Variants } from 'framer-motion'
import { formatCompactINR, formatINR } from '@/utils/currency'

export const stagger: Variants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.04 } },
}

export const riseIn: Variants = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 24 } },
}

export const listItem: Variants = {
  hidden: { opacity: 0, x: -8 },
  show: { opacity: 1, x: 0, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] } },
  exit: { opacity: 0, x: 8, transition: { duration: 0.15 } },
}

/** Wraps a page so it fades/slides in on route change. */
export function Page({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <motion.div
      className={className ?? 'space-y-6'}
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
    >
      {children}
    </motion.div>
  )
}

/** Counts up from 0 to the value when it scrolls into view (money in paise). */
export function AnimatedAmount({ paise, compact = false, className }: { paise: number; compact?: boolean; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  const inView = useInView(ref, { once: true })
  const reduce = useReducedMotion()
  const value = useMotionValue(0)
  const text = useTransform(value, (v) => (compact ? formatCompactINR(Math.round(v)) : formatINR(Math.round(v), { whole: true })))

  useEffect(() => {
    if (!inView) return
    if (reduce) {
      value.set(paise)
      return
    }
    const controls = animate(value, paise, { duration: 1.1, ease: [0.16, 1, 0.3, 1] })
    return () => controls.stop()
  }, [inView, paise, reduce, value])

  return (
    <motion.span ref={ref} className={className ? `tabular ${className}` : 'tabular'} aria-label={formatINR(paise)}>
      {text}
    </motion.span>
  )
}

export function AnimatedCount({ value, className }: { value: number; className?: string }) {
  const mv = useMotionValue(0)
  const text = useTransform(mv, (v) => Math.round(v).toLocaleString('en-IN'))
  useEffect(() => {
    const c = animate(mv, value, { duration: 0.9, ease: 'easeOut' })
    return () => c.stop()
  }, [mv, value])
  return <motion.span className={`tabular ${className ?? ''}`}>{text}</motion.span>
}
