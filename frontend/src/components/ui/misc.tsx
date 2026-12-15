import * as React from 'react'
import * as SwitchPrimitive from '@radix-ui/react-switch'
import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import { initials } from '@/utils/calculations'

export function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('relative overflow-hidden rounded-md bg-muted', className)} {...props}>
      <div className="absolute inset-0 -translate-x-full animate-shimmer bg-gradient-to-r from-transparent via-white/40 to-transparent dark:via-white/5" />
    </div>
  )
}

export const Switch = React.forwardRef<React.ElementRef<typeof SwitchPrimitive.Root>, React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>>(
  ({ className, ...props }, ref) => (
    <SwitchPrimitive.Root
      ref={ref}
      className={cn(
        'peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-input',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb className="pointer-events-none block h-5 w-5 rounded-full bg-white shadow-lg ring-0 transition-transform duration-200 data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0" />
    </SwitchPrimitive.Root>
  ),
)
Switch.displayName = 'Switch'

const AVATAR_COLORS = ['bg-orange-500', 'bg-rose-600', 'bg-amber-500', 'bg-emerald-600', 'bg-sky-600', 'bg-violet-600', 'bg-pink-600', 'bg-teal-600']

export function Avatar({ name, className }: { name: string | null | undefined; className?: string }) {
  const hash = [...(name ?? '?')].reduce((h, c) => h + c.charCodeAt(0), 0)
  return (
    <span
      className={cn(
        'inline-flex h-9 w-9 shrink-0 select-none items-center justify-center rounded-full text-xs font-bold text-white ring-2 ring-card',
        AVATAR_COLORS[hash % AVATAR_COLORS.length],
        className,
      )}
      aria-hidden
    >
      {initials(name)}
    </span>
  )
}

/** Animated progress bar (fills from 0 on mount). */
export function Progress({ value, className, barClassName, color }: { value: number; className?: string; barClassName?: string; color?: string }) {
  const clamped = Math.max(0, Math.min(100, value))
  return (
    <div className={cn('h-2 w-full overflow-hidden rounded-full bg-muted', className)} role="progressbar" aria-valuenow={Math.round(clamped)} aria-valuemin={0} aria-valuemax={100}>
      <motion.div
        className={cn('h-full rounded-full bg-primary', barClassName)}
        style={color ? { backgroundColor: color } : undefined}
        initial={{ width: 0 }}
        animate={{ width: `${clamped}%` }}
        transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  )
}

/** Segmented control with a sliding highlight (shared layout animation). */
export function Tabs<T extends string>({
  value,
  onChange,
  options,
  className,
  id,
}: {
  value: T
  onChange: (value: T) => void
  options: { value: T; label: React.ReactNode; count?: number }[]
  className?: string
  id: string
}) {
  return (
    <div className={cn('scrollbar-thin flex w-fit max-w-full gap-1 overflow-x-auto rounded-xl bg-muted p-1', className)} role="tablist">
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cn(
              'relative flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors',
              active ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {active && (
              <motion.span layoutId={`tab-${id}`} className="absolute inset-0 rounded-lg bg-card shadow-sm" transition={{ type: 'spring', stiffness: 400, damping: 32 }} />
            )}
            <span className="relative">{o.label}</span>
            {o.count !== undefined && (
              <span className={cn('relative rounded-full px-1.5 text-[11px] tabular', active ? 'bg-primary/15 text-primary' : 'bg-background/60')}>{o.count}</span>
            )}
          </button>
        )
      })}
    </div>
  )
}

export function Field({
  label,
  error,
  hint,
  children,
  htmlFor,
  required,
  className,
}: {
  label: string
  error?: string
  hint?: string
  children: React.ReactNode
  htmlFor?: string
  required?: boolean
  className?: string
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium text-foreground/90">
        {label}
        {required && <span className="ml-0.5 text-destructive">*</span>}
      </label>
      {children}
      {error ? (
        <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} className="text-xs font-medium text-destructive" role="alert">
          {error}
        </motion.p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  )
}
