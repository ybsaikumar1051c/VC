import { useEffect, useRef, useState } from 'react'
import { Ban, CheckCircle2, ChevronDown, Clock, ListChecks, Loader2, Pencil } from 'lucide-react'
import { toast } from 'sonner'
import { celebrate } from '@/components/common/Celebration'
import { runBulk } from '@/components/common/BulkBar'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { Select } from '@/components/ui/select'
import { notifyDataChanged } from '@/hooks/useFetch'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { collectionService } from '@/services/collectionService'
import type { Collection, CollectionStatus } from '@/types/collection'
import { formatINR, paiseToRupeesInput, rupeesToPaise } from '@/utils/currency'

/** What a Chandha shows: rejected and reversed both read as Cancelled. */
export type ChandhaState = 'received' | 'pending' | 'cancelled'

export const chandhaState = (s: CollectionStatus): ChandhaState => (s === 'rejected' || s === 'reversed' ? 'cancelled' : s)

export const CHANDHA_STATES: { value: ChandhaState; label: string; icon: typeof Clock; tone: string }[] = [
  { value: 'received', label: 'Collected', icon: CheckCircle2, tone: 'bg-success/12 text-success border-success/25' },
  { value: 'pending', label: 'Pending', icon: Clock, tone: 'bg-warning/15 text-amber-700 dark:text-amber-300 border-warning/30' },
  { value: 'cancelled', label: 'Cancelled', icon: Ban, tone: 'bg-muted text-muted-foreground border-border' },
]

const MAX_PAISE = 100_000_000_000

async function save(c: Collection, body: { status?: ChandhaState; amount_paise?: number; reason?: string }) {
  try {
    const updated = await collectionService.update(c.id, body)
    const name = c.donor?.full_name ?? 'donor'
    if (body.amount_paise) toast.success(`Amount changed to ${formatINR(body.amount_paise)}`, { description: name })
    else if (body.status === 'received') {
      toast.success(`${formatINR(c.amount_paise)} from ${name} collected`, { description: 'Added to the balance with a receipt.' })
      celebrate()
    } else if (body.status === 'pending') toast.success(`${name}: marked pending`, { description: 'Not counted in the balance until collected.' })
    else toast.success(`${name}: cancelled`)
    notifyDataChanged()
    return updated
  } catch (e) {
    toast.error(errorMessage(e))
    throw e
  }
}

/** Collected / Pending / Cancelled picker. Cancelling asks first. */
export function ChandhaStatusSelect({ c, className }: { c: Collection; className?: string }) {
  const state = chandhaState(c.status)
  const [busy, setBusy] = useState(false)
  const [confirmCancel, setConfirmCancel] = useState(false)
  const meta = CHANDHA_STATES.find((s) => s.value === state)!
  const Icon = busy ? Loader2 : meta.icon

  async function change(next: ChandhaState) {
    if (next === state) return
    if (next === 'cancelled') return setConfirmCancel(true)
    setBusy(true)
    try {
      await save(c, { status: next })
    } catch {
      /* toast shown */
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className={cn('inline-block', className)} onClick={(e) => e.stopPropagation()}>
      <Select
        value={state}
        onValueChange={change}
        disabled={busy}
        align="start"
        aria-label={`Status of ${formatINR(c.amount_paise)} from ${c.donor?.full_name ?? 'donor'}`}
        options={CHANDHA_STATES.map((s) => ({ value: s.value, label: s.label, icon: s.icon }))}
        contentClassName="min-w-[9rem]"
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
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Cancel this Chandha?"
        description={
          state === 'received'
            ? `${formatINR(c.amount_paise)} from ${c.donor?.full_name} comes out of the balance and its receipt is cancelled. The ledger keeps a reversal entry.`
            : `${formatINR(c.amount_paise)} from ${c.donor?.full_name}. You can set it back to Pending or Collected later.`
        }
        confirmLabel="Cancel Chandha"
        variant="destructive"
        onConfirm={async () => {
          await save(c, { status: 'cancelled' })
        }}
      />
    </div>
  )
}

/** Amount that turns into an input on click. Enter or leaving the field saves, Esc undoes. */
export function ChandhaAmount({ c, className, size = 'default' }: { c: Collection; className?: string; size?: 'default' | 'lg' }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (editing) input.current?.select()
  }, [editing])

  function start() {
    setText(paiseToRupeesInput(c.amount_paise))
    setEditing(true)
  }

  async function commit() {
    if (busy) return
    const paise = rupeesToPaise(text)
    if (paise === c.amount_paise || text.trim() === '') return setEditing(false)
    if (!paise || paise <= 0 || paise > MAX_PAISE) {
      toast.error('Enter an amount more than ₹0')
      return input.current?.focus()
    }
    setBusy(true)
    try {
      await save(c, { amount_paise: paise })
      setEditing(false)
    } catch {
      input.current?.focus()
    } finally {
      setBusy(false)
    }
  }

  const big = size === 'lg'
  if (editing)
    return (
      <div className={cn('relative inline-flex items-center', className)} onClick={(e) => e.stopPropagation()}>
        <span className={cn('pointer-events-none absolute left-2.5 font-semibold text-muted-foreground', big ? 'text-lg' : 'text-sm')}>₹</span>
        <input
          ref={input}
          inputMode="decimal"
          aria-label={`Amount from ${c.donor?.full_name ?? 'donor'}`}
          value={text}
          disabled={busy}
          onChange={(e) => setText(e.target.value.replace(/[^\d.,]/g, ''))}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commit()
            if (e.key === 'Escape') setEditing(false)
          }}
          onBlur={commit}
          className={cn(
            'rounded-lg border border-primary bg-card pl-6 pr-2 text-right font-semibold tabular shadow-sm outline-none ring-4 ring-primary/15',
            big ? 'h-11 w-40 text-xl' : 'h-8 w-28 text-sm',
          )}
        />
        {busy && <Loader2 className="ml-1.5 h-4 w-4 animate-spin text-muted-foreground" aria-hidden />}
      </div>
    )

  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        start()
      }}
      title="Change amount"
      className={cn(
        'group inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 font-semibold tabular transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20',
        big && 'text-inherit',
        className,
      )}
    >
      {formatINR(c.amount_paise)}
      <Pencil className="h-3.5 w-3.5 text-muted-foreground opacity-40 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" aria-hidden />
      <span className="sr-only">Change amount</span>
    </button>
  )
}

/** Bulk status change for the selected Chandha rows (rows already in that state are skipped). */
export function ChandhaBulkActions({ rows, onDone }: { rows: Collection[]; onDone: () => void }) {
  const [target, setTarget] = useState<ChandhaState | null>(null)
  const [progress, setProgress] = useState(0)
  const eligible = target ? rows.filter((r) => chandhaState(r.status) !== target) : []
  const total = eligible.reduce((s, r) => s + r.amount_paise, 0)
  const meta = target ? CHANDHA_STATES.find((s) => s.value === target)! : null
  return (
    <>
      <Select
        value=""
        onValueChange={(v) => {
          setProgress(0)
          setTarget(v as ChandhaState)
        }}
        placeholder="Change status…"
        renderValue={() => <span className="flex items-center gap-2"><ListChecks className="h-4 w-4 text-primary" />{`Change status (${rows.length})`}</span>}
        aria-label="Change status of selected Chandha"
        align="end"
        options={CHANDHA_STATES.map((s) => {
          const n = rows.filter((r) => chandhaState(r.status) !== s.value).length
          return { value: s.value, label: `${s.label} (${n})`, icon: s.icon, disabled: n === 0 }
        })}
        disabled={rows.length === 0}
        className="h-9 w-full border-primary/40 font-medium data-[placeholder]:text-foreground sm:w-52"
      />
      <ConfirmDialog
        open={!!target}
        onOpenChange={(o) => !o && setTarget(null)}
        title={meta ? `Mark ${eligible.length} Chandha as ${meta.label}?` : ''}
        description={
          target === 'received'
            ? `${formatINR(total)} is added to the balance, with a receipt for each.${progress ? ` Done ${progress} of ${eligible.length}…` : ''}`
            : target === 'cancelled'
              ? `${formatINR(total)} in total. Collected ones come out of the balance and their receipts are cancelled; the ledger keeps reversal entries.${progress ? ` Done ${progress} of ${eligible.length}…` : ''}`
              : `${formatINR(total)} in total. Not counted in the balance until collected.${progress ? ` Done ${progress} of ${eligible.length}…` : ''}`
        }
        confirmLabel={meta ? `Mark ${meta.label}` : 'Confirm'}
        variant={target === 'cancelled' ? 'destructive' : 'default'}
        onConfirm={async () => {
          const t = target!
          const label = CHANDHA_STATES.find((s) => s.value === t)!.label
          const { ok } = await runBulk(eligible, (r) => collectionService.update(r.id, { status: t }), (n) => `${n} Chandha marked ${label}`, setProgress)
          if (ok && t === 'received') celebrate()
          onDone()
        }}
      />
    </>
  )
}
