import { LanguageSwitch } from '@/components/common/LanguageSwitch'
import type { ReactNode } from 'react'
import { motion } from 'framer-motion'
import { LogoMark } from '@/components/layout/Logo'

/** Animated festive backdrop shared by the sign-in screens. */
export function AuthShell({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="festive-gradient relative flex min-h-dvh items-center justify-center overflow-hidden px-4 py-10 pt-[calc(2.5rem+env(safe-area-inset-top))]">
      <Mandala className="absolute -left-40 -top-40 h-[520px] w-[520px] text-primary/10" />
      <Mandala className="absolute -bottom-48 -right-40 h-[600px] w-[600px] text-maroon/10" reverse />
      <Diyas />

      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 200, damping: 22 }}
        className="glass relative w-full max-w-md rounded-3xl border p-7 shadow-lift sm:p-9"
      >
        <div className="mb-7 flex flex-col items-center text-center">
          <motion.div
            initial={{ scale: 0, rotate: -30 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.15 }}
            className="mb-4"
          >
            <LogoMark className="h-14 w-14 drop-shadow-lg" animated />
          </motion.div>
          <motion.h1 initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="font-display text-2xl font-semibold tracking-tight">
            {title}
          </motion.h1>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.35 }} className="mt-1 text-sm text-muted-foreground">
            {subtitle}
          </motion.p>
        </div>
        {children}
        <div className="mt-6 flex justify-center">
          <LanguageSwitch />
        </div>
      </motion.div>
    </div>
  )
}

function Mandala({ className, reverse }: { className?: string; reverse?: boolean }) {
  return (
    <svg viewBox="0 0 200 200" className={`${className} ${reverse ? '[animation-direction:reverse]' : ''} animate-spin-slow`} aria-hidden>
      <g fill="none" stroke="currentColor" strokeWidth="1.2">
        {Array.from({ length: 16 }).map((_, i) => (
          <ellipse key={i} cx="100" cy="55" rx="14" ry="45" transform={`rotate(${i * 22.5} 100 100)`} />
        ))}
        {Array.from({ length: 8 }).map((_, i) => (
          <circle key={`c${i}`} cx="100" cy="22" r="6" transform={`rotate(${i * 45} 100 100)`} />
        ))}
        <circle cx="100" cy="100" r="20" />
        <circle cx="100" cy="100" r="92" />
        <circle cx="100" cy="100" r="98" strokeDasharray="2 4" />
      </g>
    </svg>
  )
}

function Diyas() {
  const diyas = [
    { left: '8%', top: '72%', delay: 0 },
    { left: '88%', top: '18%', delay: 1.2 },
    { left: '80%', top: '78%', delay: 0.6 },
    { left: '14%', top: '16%', delay: 1.8 },
  ]
  return (
    <>
      {diyas.map((d, i) => (
        <motion.div
          key={i}
          className="absolute hidden sm:block"
          style={{ left: d.left, top: d.top }}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: [0, -10, 0] }}
          transition={{ opacity: { delay: 0.4 + i * 0.15 }, y: { duration: 5, repeat: Infinity, delay: d.delay, ease: 'easeInOut' } }}
          aria-hidden
        >
          <div className="relative flex flex-col items-center">
            <span className="h-5 w-3.5 origin-bottom animate-flicker rounded-[50%_50%_50%_50%/60%_60%_40%_40%] bg-gradient-to-t from-orange-600 via-amber-400 to-yellow-100 shadow-[0_0_24px_8px_rgba(251,146,60,0.45)]" />
            <span className="-mt-0.5 h-4 w-12 rounded-b-full bg-gradient-to-b from-amber-700 to-orange-900 shadow-md" />
          </div>
        </motion.div>
      ))}
    </>
  )
}
