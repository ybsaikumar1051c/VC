import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowRight, CalendarClock, Crown, Download, Radio, Undo2, Wallet } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { celebrate } from '@/components/common/Celebration'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ErrorState } from '@/components/common/EmptyState'
import { Loader } from '@/components/common/Loader'
import { listItem, Page, stagger } from '@/components/common/Motion'
import { DetailRow, PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Timeline } from '@/components/common/Timeline'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Avatar, Field } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { downloadReceipt } from '@/lib/pdf'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { auctionService } from '@/services/auctionService'
import type { Auction } from '@/types/auction'
import type { PaymentMode } from '@/types/user'
import { formatINR, PAYMENT_MODE_LABELS } from '@/utils/currency'
import { formatDate, formatDateTime, todayISO } from '@/utils/date'
import { DatePicker } from '@/components/forms/DatePicker'
import { PAYMENT_MODES } from '../collections/AddCollection'
import { ContactButtons } from '@/components/messages/ContactButtons'
import { AuctionAmount, AuctionStatusSelect } from '@/components/auction/AuctionControls'
import { auctionVars } from '@/lib/messageVars'

export default function AuctionDetails() {
  const { id = '' } = useParams()
  const { can, festival, selectFestival } = useAuth()
  const navigate = useNavigate()
  const [carryOpen, setCarryOpen] = useState(false)
  const [undoOpen, setUndoOpen] = useState(false)
  const { data: a, loading, error, reload } = useFetch(() => auctionService.get(id), [id])
  const [payOpen, setPayOpen] = useState(false)

  if (loading && !a) return <Loader />
  if (error || !a) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />

  return (
    <Page>
      <PageHeader
        backTo="/auction"
        eyebrow={a.reference}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {a.item_name} <AuctionStatusSelect a={a} />
          </span>
        }
        description={`${formatDate(a.auction_date)} · Base price ${formatINR(a.base_price_paise)}`}
        actions={
          <>
            {a.receipt && festival && (
              <Button variant="outline" onClick={() => downloadReceipt({ ...a.receipt!, description: `${a.item_name} auction` }, festival)}>
                <Download /> Receipt
              </Button>
            )}
            {a.status === 'open' && (
              <Button asChild>
                <Link to={`/auction/${a.id}/live`}>
                  <Radio className="animate-pulse" /> Open live bidding
                </Link>
              </Button>
            )}
            {a.status === 'closed' && can('auctions.manage') && (
              <Button variant="outline" onClick={() => setCarryOpen(true)}>
                <CalendarClock /> Pay next year
              </Button>
            )}
            {a.status === 'carried_forward' && can('auctions.manage') && (!a.carried_to || a.carried_to.status === 'closed') && (
              <Button variant="ghost" onClick={() => setUndoOpen(true)}>
                <Undo2 /> Undo
              </Button>
            )}
            {a.status === 'closed' && can('collections.verify') && (
              <Button variant="success" onClick={() => setPayOpen(true)}>
                <Wallet /> Record payment
              </Button>
            )}
          </>
        }
      />

      {a.winning_bid && (
        <motion.div
          initial={{ opacity: 0, scale: 0.97 }}
          animate={{ opacity: 1, scale: 1 }}
          className="relative flex flex-wrap items-center gap-4 overflow-hidden rounded-3xl border border-amber-400/40 bg-gradient-to-r from-amber-100 to-orange-100 p-5 dark:from-amber-950/40 dark:to-orange-950/40"
        >
          <motion.div
            animate={{ rotate: [0, -10, 10, 0], y: [0, -3, 0] }}
            transition={{ duration: 2, repeat: Infinity, repeatDelay: 2 }}
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-yellow-300 to-amber-500 text-white shadow-lg"
          >
            <Crown className="h-7 w-7" />
          </motion.div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-300">Winner</p>
            <p className="break-words text-xl font-bold leading-tight">{a.winning_bid.bidder_name}</p>
            <p className="text-sm text-muted-foreground">
              {a.status === 'paid'
                ? `Paid by ${PAYMENT_MODE_LABELS[a.payment_mode ?? '']} on ${formatDate(a.paid_at)}`
                : a.status === 'carried_forward'
                  ? `Pays next year with ${a.carry_interest_pct ?? 0}% interest`
                  : ['cancelled', 'reversed'].includes(a.status)
                    ? 'Auction cancelled'
                    : 'Payment pending'}
            </p>
          </div>
          <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:flex-col sm:items-end">
            <AuctionAmount a={a} className="text-2xl font-extrabold" />
            <ContactButtons
              phone={a.winning_bid.bidder_phone}
              name={a.winning_bid.donor?.official_name?.trim() || a.winning_bid.bidder_name}
              vars={auctionVars(a)}
              template={a.status === 'paid' ? 'custom' : 'auction_won'}
              size="sm"
            />
          </div>
        </motion.div>
      )}

      {(a.carried_from || a.status === 'carried_forward') && (
        <CarryPanel
          a={a}
          onOpen={(fid, auctionId) => {
            selectFestival(fid)
            navigate(`/auction/${auctionId}`)
          }}
        />
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>All bids ({a.bids?.length ?? 0})</CardTitle>
          </CardHeader>
          <CardContent>
            {a.bids?.length ? (
              <motion.ol variants={stagger} initial="hidden" animate="show" className="space-y-2">
                {a.bids.map((b, i) => (
                  <motion.li
                    key={b.id}
                    variants={listItem}
                    className={cn('flex items-center gap-3 rounded-xl p-3', b.id === a.winning_bid_id || (i === 0 && a.status === 'open') ? 'bg-amber-500/10' : 'bg-muted/40')}
                  >
                    <span className="w-6 shrink-0 text-center text-sm font-bold text-muted-foreground">#{i + 1}</span>
                    <Avatar name={b.bidder_name} className="hidden h-8 w-8 shrink-0 sm:inline-flex" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold leading-snug">{b.bidder_name}</p>
                      <div className="flex flex-wrap items-baseline justify-between gap-x-2">
                        <p className="text-xs text-muted-foreground">{formatDateTime(b.created_at)}</p>
                        <p className="font-bold tabular">{formatINR(b.amount_paise)}</p>
                      </div>
                    </div>
                    <ContactButtons phone={b.bidder_phone} name={b.bidder_name} vars={auctionVars(a)} template={a.status === 'open' ? 'auction' : 'custom'} size="sm" />
                  </motion.li>
                ))}
              </motion.ol>
            ) : (
              <p className="py-6 text-center text-sm text-muted-foreground">No bids yet.</p>
            )}
          </CardContent>
        </Card>
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle>Progress</CardTitle>
            </CardHeader>
            <CardContent>
              <Timeline
                steps={[
                  { label: 'Bidding opened', at: formatDateTime(a.created_at), done: true },
                  a.status === 'cancelled'
                    ? { label: 'Cancelled', done: true, tone: 'bad' }
                    : { label: 'Bidding closed, winner declared', done: !!a.winning_bid_id },
                  ...(a.status === 'carried_forward' ? [{ label: `Carried to next year with ${a.carry_interest_pct ?? 0}% interest`, done: true }] : []),
                  { label: 'Payment received & posted to ledger', at: a.paid_at ? formatDateTime(a.paid_at) : undefined, done: ['paid', 'reversed'].includes(a.status) },
                  ...(a.status === 'reversed' ? [{ label: 'Payment reversed', done: true, tone: 'bad' as const }] : []),
                ]}
              />
            </CardContent>
          </Card>
          {a.description && (
            <Card>
              <CardContent className="pt-5">
                <dl className="divide-y">
                  <DetailRow label="Description">{a.description}</DetailRow>
                  {a.payment_reference && <DetailRow label="Payment ref">{a.payment_reference}</DetailRow>}
                </dl>
              </CardContent>
            </Card>
          )}
        </div>
      </div>

      <PaymentDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        amount={a.winning_bid?.amount_paise ?? 0}
        name={a.winning_bid?.bidder_name ?? ''}
        onPay={async (mode, ref) => {
          await auctionService.pay(a.id, mode, ref)
          celebrate()
          toast.success('Payment recorded — credit posted and receipt issued')
          notifyDataChanged()
        }}
      />
      {a.winning_bid && (
        <CarryForwardDialog
          open={carryOpen}
          onOpenChange={setCarryOpen}
          amount={a.winning_bid.amount_paise}
          name={a.winning_bid.bidder_name}
          onCarry={async (pct) => {
            const r = await auctionService.carryForward(a.id, pct)
            toast.success(r.carried_to ? `Added to ${r.carried_to.festival_name ?? 'next year'} as unpaid` : 'Carried forward — it will be added to next year when you start it')
            notifyDataChanged()
          }}
        />
      )}
      <ConfirmDialog
        open={undoOpen}
        onOpenChange={setUndoOpen}
        title="Undo pay next year?"
        description={a.carried_to ? `The unpaid laddu in ${a.carried_to.festival_name ?? 'next year'} is cancelled and this one is awaiting payment again.` : 'This laddu is awaiting payment again.'}
        confirmLabel="Undo"
        onConfirm={async () => {
          try {
            await auctionService.undoCarryForward(a.id)
            toast.success('Undone — awaiting payment again')
            notifyDataChanged()
          } catch (e) {
            toast.error(errorMessage(e))
            throw e
          }
        }}
      />
    </Page>
  )
}

/** Shared "record payment" dialog (auctions and expenses). */
export function PaymentDialog({
  open,
  onOpenChange,
  amount,
  name,
  title = 'Record payment received',
  confirmLabel = 'Confirm payment',
  paidOn,
  onPay,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  amount: number
  name: string
  title?: string
  confirmLabel?: string
  /** Ask the day the money was paid (expenses). ownDate: offer "each bill's own date" for several bills. */
  paidOn?: { defaultDate: string; ownDate?: boolean; ownDateDefault?: boolean }
  /** date: the paid-on day; null = each bill's own date; undefined when not asked. */
  onPay: (mode: PaymentMode, ref?: string, date?: string | null) => Promise<void>
}) {
  const [mode, setMode] = useState<PaymentMode>('cash')
  const [ref, setRef] = useState('')
  const [busy, setBusy] = useState(false)
  const [date, setDate] = useState('')
  const [ownDate, setOwnDate] = useState(false)
  useEffect(() => {
    if (!open || !paidOn) return
    setDate(paidOn.defaultDate)
    setOwnDate(!!paidOn.ownDate && !!paidOn.ownDateDefault)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={title}
      description={`${formatINR(amount)} · ${name}`}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            variant="success"
            loading={busy}
            onClick={async () => {
              setBusy(true)
              try {
                if (paidOn && !ownDate && !date) throw new Error('Choose the date it was paid.')
                await onPay(mode, ref.trim() || undefined, paidOn ? (ownDate ? null : date) : undefined)
                onOpenChange(false)
              } catch (e) {
                toast.error(errorMessage(e))
              } finally {
                setBusy(false)
              }
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-4 gap-2">
          {PAYMENT_MODES.map((m) => (
            <button
              key={m.value}
              type="button"
              onClick={() => setMode(m.value)}
              className={cn(
                'flex flex-col items-center gap-1.5 rounded-xl border p-3 text-xs font-semibold transition',
                mode === m.value ? 'border-primary bg-primary/10 text-primary ring-2 ring-primary' : 'hover:bg-accent/50',
              )}
            >
              <m.icon className="h-5 w-5" /> {m.label}
            </button>
          ))}
        </div>
        {mode !== 'cash' && (
          <Field label="Transaction / cheque reference">
            <Input value={ref} onChange={(e) => setRef(e.target.value)} />
          </Field>
        )}
        {paidOn && (
          <div className="space-y-2">
            {paidOn.ownDate && (
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <input type="checkbox" className="h-4 w-4 accent-[hsl(var(--primary))]" checked={ownDate} onChange={(e) => setOwnDate(e.target.checked)} />
                Use each bill's own date
              </label>
            )}
            {!ownDate && (
              <Field label="Paid on" hint="The day the money was actually paid. The ledger entry is dated this day.">
                <DatePicker value={date} onChange={(v) => setDate(v ?? '')} max={todayISO()} aria-label="Paid on" />
              </Field>
            )}
          </div>
        )}
        <p className="rounded-xl bg-muted p-3 text-xs text-muted-foreground">
          This posts one entry to the ledger. It can't be edited later — mistakes are corrected with a reversal entry.
        </p>
      </div>
    </Dialog>
  )
}

/** Where a carried laddu came from, or where it went. */
function CarryPanel({ a, onOpen }: { a: Auction; onOpen: (festivalId: string, auctionId: string) => void }) {
  const from = a.carried_from
  const to = a.carried_to
  return (
    <Card className="border-sky-300/50 bg-sky-50/60 dark:border-sky-800/50 dark:bg-sky-950/20">
      <CardContent className="flex flex-wrap items-center gap-3 p-4">
        <CalendarClock className="h-5 w-5 shrink-0 text-sky-600" />
        <div className="min-w-0 flex-1 text-sm">
          {from ? (
            <>
              <p className="font-semibold">{`Carried forward from ${from.festival_name ?? from.year}`}</p>
              <p className="text-muted-foreground">
                {`Bid ${formatINR(a.carried_principal_paise ?? 0)} + interest ${formatINR(a.carried_interest_paise ?? 0)} = ${formatINR(a.winning_bid?.amount_paise ?? 0)}`}
              </p>
            </>
          ) : to ? (
            <>
              <p className="font-semibold">{`Moved to ${to.festival_name ?? to.year} with ${a.carry_interest_pct ?? 0}% interest`}</p>
              <p className="flex flex-wrap items-center gap-2 text-muted-foreground">
                <span>{`Due there: ${formatINR(to.amount_paise ?? 0)}`}</span> <StatusBadge status={to.status} />
              </p>
            </>
          ) : (
            <>
              <p className="font-semibold">{`Pays next year with ${a.carry_interest_pct ?? 0}% interest`}</p>
              <p className="text-muted-foreground">Next year&apos;s festival isn&apos;t created yet. The laddu is added there, unpaid, as soon as you start next year.</p>
            </>
          )}
        </div>
        {(from || to) && (
          <Button size="sm" variant="outline" onClick={() => onOpen((from ?? to)!.festival_id, (from ?? to)!.id)}>
            {`Open ${(from ?? to)!.year ?? ''}`} <ArrowRight />
          </Button>
        )}
      </CardContent>
    </Card>
  )
}

/** "Pay next year" with an interest rate the committee chooses. */
function CarryForwardDialog({
  open,
  onOpenChange,
  amount,
  name,
  onCarry,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  amount: number
  name: string
  onCarry: (pct: number) => Promise<void>
}) {
  const [pct, setPct] = useState('10')
  const [busy, setBusy] = useState(false)
  const n = Number(pct)
  const valid = pct.trim() !== '' && Number.isFinite(n) && n >= 0 && n <= 100
  const interest = valid ? Math.round((amount * n) / 100) : 0
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title="Pay next year"
      description={`${name} will pay ${formatINR(amount)} next year, with interest.`}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button
            loading={busy}
            disabled={!valid}
            onClick={async () => {
              setBusy(true)
              try {
                await onCarry(Math.round(n * 100) / 100)
                onOpenChange(false)
              } catch (e) {
                toast.error(errorMessage(e))
              } finally {
                setBusy(false)
              }
            }}
          >
            <CalendarClock /> Carry forward
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Interest for one year (%)" htmlFor="carry-pct" error={valid ? undefined : 'Enter 0 to 100'} hint="0 for no interest">
          <Input id="carry-pct" type="number" inputMode="decimal" min={0} max={100} step="0.5" value={pct} onChange={(e) => setPct(e.target.value)} />
        </Field>
        <div className="space-y-1.5 rounded-xl bg-muted/50 p-3 text-sm">
          <p className="flex justify-between"><span className="text-muted-foreground">Winning bid</span><span className="tabular">{formatINR(amount)}</span></p>
          <p className="flex justify-between"><span className="text-muted-foreground">Interest</span><span className="tabular">{formatINR(interest)}</span></p>
          <p className="flex justify-between border-t pt-1.5 font-semibold"><span>Due next year</span><span className="tabular">{formatINR(amount + interest)}</span></p>
        </div>
        <p className="text-xs text-muted-foreground">
          It shows in next year&apos;s Laddu auction as awaiting payment, and the money counts in the year it is paid. Not paid next year either? Carry it forward again: interest is then added on the new total.
        </p>
      </div>
    </Dialog>
  )
}
