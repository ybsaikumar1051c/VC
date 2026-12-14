import { useEffect, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'

const EVENT = 'vf:celebrate'
const PETAL_COLORS = ['#f97316', '#fb923c', '#facc15', '#fbbf24', '#ea580c', '#fde047', '#dc2626']

/** Fire a shower of marigold petals (e.g. receipt issued, auction won). */
export function celebrate() {
  window.dispatchEvent(new Event(EVENT))
}

interface Petal {
  id: number
  x: number
  delay: number
  duration: number
  rotate: number
  size: number
  color: string
  drift: number
}

export function CelebrationLayer() {
  const reduce = useReducedMotion()
  const [bursts, setBursts] = useState<{ id: number; petals: Petal[] }[]>([])

  useEffect(() => {
    const onCelebrate = () => {
      if (reduce) return
      const id = Date.now()
      const petals = Array.from({ length: 42 }, (_, i) => ({
        id: i,
        x: Math.random() * 100,
        delay: Math.random() * 0.4,
        duration: 1.8 + Math.random() * 1.4,
        rotate: (Math.random() - 0.5) * 720,
        size: 8 + Math.random() * 10,
        color: PETAL_COLORS[i % PETAL_COLORS.length],
        drift: (Math.random() - 0.5) * 120,
      }))
      setBursts((b) => [...b, { id, petals }])
      setTimeout(() => setBursts((b) => b.filter((x) => x.id !== id)), 3600)
    }
    window.addEventListener(EVENT, onCelebrate)
    return () => window.removeEventListener(EVENT, onCelebrate)
  }, [reduce])

  return (
    <div className="pointer-events-none fixed inset-0 z-[100] overflow-hidden" aria-hidden>
      <AnimatePresence>
        {bursts.flatMap((b) =>
          b.petals.map((p) => (
            <motion.span
              key={`${b.id}-${p.id}`}
              className="absolute top-0 block rounded-[60%_0_60%_0]"
              style={{ left: `${p.x}%`, width: p.size, height: p.size * 1.4, background: p.color }}
              initial={{ y: -40, x: 0, rotate: 0, opacity: 1 }}
              animate={{ y: '105vh', x: p.drift, rotate: p.rotate, opacity: [1, 1, 0.8, 0] }}
              exit={{ opacity: 0 }}
              transition={{ duration: p.duration, delay: p.delay, ease: [0.25, 0.1, 0.4, 1] }}
            />
          )),
        )}
      </AnimatePresence>
    </div>
  )
}
