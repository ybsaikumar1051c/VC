import { motion } from 'framer-motion'
import { Check, X } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface TimelineStep {
  label: string
  by?: string | null
  at?: string
  done: boolean
  tone?: 'bad'
  note?: string | null
}

/** Vertical status timeline; the connecting line draws itself as steps complete. */
export function Timeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <ol className="relative">
      {steps.map((s, i) => {
        const last = i === steps.length - 1
        return (
          <motion.li
            key={s.label}
            initial={{ opacity: 0, x: -6 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: i * 0.12 }}
            className="relative flex gap-3 pb-6 last:pb-0"
          >
            {!last && (
              <span className="absolute left-[13px] top-7 h-[calc(100%-1.75rem)] w-0.5 overflow-hidden rounded bg-border">
                <motion.span
                  className="block w-full bg-primary"
                  initial={{ height: 0 }}
                  animate={{ height: steps[i + 1].done ? '100%' : '0%' }}
                  transition={{ delay: 0.2 + i * 0.15, duration: 0.5 }}
                />
              </span>
            )}
            <motion.span
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 400, damping: 18, delay: i * 0.12 }}
              className={cn(
                'relative z-10 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2',
                s.done && s.tone === 'bad' && 'border-destructive bg-destructive text-white',
                s.done && s.tone !== 'bad' && 'border-primary bg-primary text-primary-foreground',
                !s.done && 'border-dashed border-muted-foreground/40 bg-card',
              )}
            >
              {s.done && (s.tone === 'bad' ? <X className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />)}
            </motion.span>
            <div className="min-w-0 pt-0.5">
              <p className={cn('text-sm font-semibold', !s.done && 'text-muted-foreground')}>{s.label}</p>
              {s.done && (s.by || s.at) && (
                <p className="text-xs text-muted-foreground">
                  {s.by}
                  {s.by && s.at && ' · '}
                  {s.at}
                </p>
              )}
              {!s.done && <p className="text-xs text-muted-foreground">Waiting</p>}
              {s.note && <p className="mt-1 rounded-lg bg-muted px-2.5 py-1.5 text-xs">{s.note}</p>}
            </div>
          </motion.li>
        )
      })}
    </ol>
  )
}
