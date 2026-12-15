import { Ban, CalendarClock, CheckCircle2, Circle, Clock, Gavel, Handshake, RotateCcw, Wallet, XCircle } from 'lucide-react'
import { Badge, type BadgeProps } from '@/components/ui/badge'

type Variant = NonNullable<BadgeProps['variant']>

/** Status always shows an icon + label, never colour alone. */
const STATUS: Record<string, { label: string; variant: Variant; icon: typeof Clock; pulse?: boolean }> = {
  pending: { label: 'Pending', variant: 'warning', icon: Clock, pulse: true },
  received: { label: 'Collected', variant: 'success', icon: CheckCircle2 },
  approved: { label: 'Approved', variant: 'info', icon: CheckCircle2 },
  paid: { label: 'Paid', variant: 'success', icon: Wallet },
  rejected: { label: 'Rejected', variant: 'destructive', icon: XCircle },
  reversed: { label: 'Reversed', variant: 'muted', icon: RotateCcw },
  open: { label: 'Bidding open', variant: 'default', icon: Gavel, pulse: true },
  closed: { label: 'Awaiting payment', variant: 'warning', icon: Clock },
  carried_forward: { label: 'Pays next year', variant: 'info', icon: CalendarClock },
  cancelled: { label: 'Cancelled', variant: 'muted', icon: Ban },
  pledged: { label: 'To confirm', variant: 'warning', icon: Handshake },
  fulfilled: { label: 'Fulfilled', variant: 'success', icon: CheckCircle2 },
  scheduled: { label: 'Scheduled', variant: 'info', icon: CalendarClock },
  done: { label: 'Done', variant: 'success', icon: CheckCircle2 },
  credit: { label: 'Credit', variant: 'success', icon: Circle },
  debit: { label: 'Debit', variant: 'destructive', icon: Circle },
}

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const s = STATUS[status] ?? { label: status, variant: 'muted' as Variant, icon: Circle }
  const Icon = s.icon
  return (
    <Badge variant={s.variant} className={className}>
      <span className="relative flex">
        {s.pulse && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-30" />}
        <Icon className="relative" />
      </span>
      {s.label}
    </Badge>
  )
}
