import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { Skeleton } from '@/components/ui/misc'

/** Festive loader: a diya flame over a spinning rangoli ring. */
export function Loader({ label = 'Loading…', className, fullScreen = false }: { label?: string; className?: string; fullScreen?: boolean }) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-4 py-16', fullScreen && 'min-h-dvh', className)} role="status" aria-live="polite">
      <div className="relative h-16 w-16">
        <motion.div
          className="absolute inset-0 rounded-full border-[3px] border-dashed border-primary/40"
          animate={{ rotate: 360 }}
          transition={{ duration: 6, repeat: Infinity, ease: 'linear' }}
        />
        <motion.div
          className="absolute inset-2 rounded-full border-2 border-primary/20 border-t-primary"
          animate={{ rotate: -360 }}
          transition={{ duration: 1.2, repeat: Infinity, ease: 'linear' }}
        />
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="block h-4 w-3 origin-bottom animate-flicker rounded-[50%_50%_50%_50%/60%_60%_40%_40%] bg-gradient-to-t from-orange-600 via-amber-400 to-yellow-200 shadow-[0_0_16px_4px_rgba(251,146,60,0.5)]" />
        </div>
      </div>
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
    </div>
  )
}

export function TableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="space-y-3 p-4">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3" style={{ opacity: 1 - i * 0.12 }}>
          <Skeleton className="h-9 w-9 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-1/5" />
          </div>
          <Skeleton className="h-4 w-20" />
        </div>
      ))}
    </div>
  )
}

export function CardsSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="space-y-3 rounded-2xl border bg-card p-5">
          <Skeleton className="h-9 w-9 rounded-xl" />
          <Skeleton className="h-3 w-2/3" />
          <Skeleton className="h-6 w-1/2" />
        </div>
      ))}
    </div>
  )
}
