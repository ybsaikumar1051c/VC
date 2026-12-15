import { useEffect, useRef, useState } from 'react'
import { Ban, ChevronDown, Clock, Gavel, Loader2, Pencil, Wallet } from 'lucide-react'
import { toast } from 'sonner'
import { celebrate } from '@/components/common/Celebration'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Select } from '@/components/ui/select'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged } from '@/hooks/useFetch'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { auctionService, type AuctionUpdate } from '@/services/auctionService'
import type { Auction } from '@/types/auction'
import { formatINR, paiseToRupeesInput, rupeesToPaise } from '@/utils/currency'
import { PaymentDialog } from '@/pages/auction/AuctionDetails'

type EditableStatus = 'open' | 'closed' | 'paid' | 'cancelled'

const STATES: { value: EditableStatus; label: string; icon: typeof Clock; tone: string }[] = [
  { value: 'open', label: 'Bidding open', icon: Gavel, tone: 'bg-primary/10 text-primary border-primary/25' },
  { value: 'closed', label: 'Awaiting payment', icon: Clock, tone: 'bg-warning/15 text-amber-700 dark:text-amber-300 border-warning/30' },
  { value: 'paid', label: 'Paid', icon: Wallet, tone: 'bg-success/12 text-success border-success/25' },
  { value: 'cancelled', label: 'Cancelled', icon: Ban, tone: 'bg-muted text-muted-foreground border-border' },
]

const MAX_PAISE = 100_000_000_000

async function save(a: Auction, body: AuctionUpdate, message: string) {
  try {
    await auctionService.update(a.id, body)
    toast.success(message)
    if (body.status === 'paid') celebrate()
    notifyDataChanged()
  } catch (e) {
    toast.error(errorMessage(e))
    throw e
  }
}

/** Bidding open / Awaiting payment / Paid / Cancelled. Money changes ask first. */
export function AuctionStatusSelect({ a }: { a: Auction }) {
  const { can } = useAuth()
  const cur: EditableStatus | null = a.status === 'reversed' ? 'cancelled' : a.status === 'carried_forward' ? null : a.status
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState<EditableStatus | null>(null)
  const [paying, setPaying] = useState(false)
  if (!cur || !can('auctions.manage')) return <StatusBadge status={a.status} className="text-sm" />
  const meta = STATES.find((s) => s.value === cur)!
  const Icon = busy ? Loader2 : meta.icon
  const amount = a.winning_bid?.amount_paise ?? a.highest_bid_paise ?? 0
  const winner = a.winning_bid?.bidder_name ?? a.highest_bidder ?? ''

  async function go(next: EditableStatus) {
    setBusy(true)
    try {
      await save(a, { status: next }, next === 'open' ? 'Bidding is open again' : next === 'closed' ? 'Awaiting payment' : 'Auction cancelled')
    } catch {
      /* toast shown */
    } finally {
      setBusy(false)
    }
  }

  function change(next: EditableStatus) {
    if (next === cur) return
    if (next === 'paid') return setPaying(true)
    if (cur === 'paid' || next === 'cancelled' || (next === 'open' && cur === 'closed')) return setConfirm(next)
    void go(next)
  }

  const confirmText: Record<EditableStatus, { title: string; body: string; label: string }> = {
    open: { title: 'Open bidding again?', body: cur === 'paid' ? `The payment of ${formatINR(amount)} is taken out of the balance (a reversal entry is kept) and its receipt is cancelled. The winner is cleared until you close bidding again.` : 'The winner is cleared until you close bidding again.', label: 'Open bidding' },
    closed: { title: 'Mark as awaiting payment?', body: `The payment of ${formatINR(amount)} is taken out of the balance (a reversal entry is kept) and its receipt is cancelled.`, label: 'Awaiting payment' },
    paid: { title: '', body: '', label: '' },
    cancelled: { title: 'Cancel this auction?', body: cur === 'paid' ? `The payment of ${formatINR(amount)} is taken out of the balance (a reversal entry is kept) and its receipt is cancelled.` : 'No money has been received, so nothing changes in the ledger.', label: 'Cancel auction' },
  }
  const c = confirm ? confirmText[confirm] : null

  return (
    <span className="inline-block">
      <Select
        value={cur}
        onValueChange={(v) => change(v as EditableStatus)}
        disabled={busy}
        align="start"
        aria-label={`Status of ${a.item_name}`}
        options={STATES.map((s) => ({ value: s.value, label: s.label, icon: s.icon }))}
        contentClassName="min-w-[11rem]"
        triggerClassName={cn(
          'group inline-flex h-8 items-center gap-1.5 rounded-full border pl-2.5 pr-2 font-sans text-xs font-semibold tracking-normal transition-[box-shadow,filter] hover:brightness-95 dark:hover:brightness-110',
          'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 data-[state=open]:ring-4 data-[state=open]:ring-primary/15 disabled:cursor-wait',
          meta.tone,
        )}
        renderValue={() => (
          <>
            <Icon className={cn('h-3.5 w-3.5 shrink-0', busy && 'animate-spin')} aria-hidden />
            <span>{meta.label}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60 transition-transform group-data-[state=open]:rotate-180" aria-hidden />
          </>
        )}
      />
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={c?.title ?? ''}
        description={c?.body ?? ''}
        confirmLabel={c?.label ?? ''}
        variant={confirm === 'cancelled' ? 'destructive' : undefined}
        onConfirm={async () => {
          const next = confirm!
          await save(a, { status: next }, next === 'open' ? 'Bidding is open again' : next === 'closed' ? 'Awaiting payment' : 'Auction cancelled')
        }}
      />
      <PaymentDialog
        open={paying}
        onOpenChange={setPaying}
        amount={amount}
        name={winner}
        onPay={async (mode, ref) => {
          void ref
          await auctionService.update(a.id, { status: 'paid', payment_mode: mode })
          celebrate()
          toast.success('Payment recorded — credit posted and receipt issued')
          notifyDataChanged()
        }}
      />
    </span>
  )
}

/** Winning amount that turns into an input on click. Enter or leaving the field saves, Esc undoes. */
export function AuctionAmount({ a, className }: { a: Auction; className?: string }) {
  const { can } = useAuth()
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const amount = a.winning_bid?.amount_paise ?? 0
  const editable = !!a.winning_bid && ['closed', 'paid', 'cancelled', 'reversed'].includes(a.status) && can('auctions.manage')

  useEffect(() => {
    if (editing) input.current?.select()
  }, [editing])

  async function commit() {
    if (busy) return
    const paise = rupeesToPaise(text)
    if (paise === amount || text.trim() === '') return setEditing(false)
    if (!paise || paise <= 0 || paise > MAX_PAISE) {
      toast.error('Enter an amount more than ₹0')
      return input.current?.focus()
    }
    setBusy(true)
    try {
      await save(a, { amount_paise: paise }, `Amount changed to ${formatINR(paise)}`)
      setEditing(false)
    } catch {
      input.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  if (!editable) return <span className={cn('tabular', className)}>{formatINR(amount)}</span>
  if (editing)
    return (
      <span className="relative inline-flex items-center">
        <span className="pointer-events-none absolute left-2.5 text-lg font-semibold text-muted-foreground">₹</span>
        <input
          ref={input}
          inputMode="decimal"
          aria-label={`Winning amount for ${a.item_name}`}
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ''))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit()
            if (e.key === 'Escape') setEditing(false)
          }}
          onBlur={commit}
          className="h-11 w-40 rounded-lg border border-primary bg-card pl-6 pr-2 text-right text-xl font-semibold tabular shadow-sm outline-none ring-4 ring-primary/15"
        />
        {busy && <Loader2 className="ml-1.5 h-4 w-4 animate-spin text-muted-foreground" aria-hidden />}
      </span>
    )
  return (
    <button
      type="button"
      onClick={() => {
        setText(paiseToRupeesInput(amount))
        setEditing(true)
      }}
      title="Change amount"
      className={cn('group inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 tabular transition-colors hover:bg-black/5 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 dark:hover:bg-white/10', className)}
    >
      {formatINR(amount)}
      <Pencil className="h-4 w-4 text-muted-foreground opacity-50 transition-opacity group-hover:opacity-100" aria-hidden />
      <span className="sr-only">Change amount</span>
    </button>
  )
}
