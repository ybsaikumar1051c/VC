import * as React from 'react'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from '@/lib/utils'

const badgeVariants = cva('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap [&_svg]:size-3', {
  variants: {
    variant: {
      default: 'bg-primary/10 text-primary',
      success: 'bg-success/12 text-success',
      warning: 'bg-warning/15 text-amber-700 dark:text-amber-300',
      destructive: 'bg-destructive/10 text-destructive',
      muted: 'bg-muted text-muted-foreground',
      info: 'bg-blue-500/10 text-blue-700 dark:text-blue-300',
      maroon: 'bg-maroon/10 text-maroon dark:text-rose-300',
      outline: 'border text-foreground',
    },
  },
  defaultVariants: { variant: 'default' },
})

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />
}
