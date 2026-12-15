import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, Crown, Gavel, Link2, Maximize2, Minimize2 } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { celebrate } from '@/components/common/Celebration'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ErrorState } from '@/components/common/EmptyState'
import { Loader } from '@/components/common/Loader'
import { AnimatedAmount } from '@/components/common/Motion'
import { StatusBadge } from '@/components/common/StatusBadge'
import { AmountInput } from '@/components/forms/AmountInput'
import { Button } from '@/components/ui/button'
import { Avatar } from '@/components/ui/misc'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { usePermissions } from '@/hooks/usePermissions'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { auctionService } from '@/services/auctionService'
import { newIdempotencyKey } from '@/utils/calculations'
import { formatINR } from '@/utils/currency'
import { timeAgo } from '@/utils/date'
import { BidderInput, EMPTY_BIDDER, type Bidder } from './BidderInput'

const INCREMENTS = [500, 1000, 2000, 5000] // rupees

/**
 * Live bidding screen for the auctioneer's phone/laptop (or a projector in
 * full-screen mode). Big animated highest bid, quick increments, live feed.
 */
export default function AddBid() {
  const { id = '' } = useParams()
  const { can } = usePermissions()
  const { data: a, loading, error, reload, setData } = useFetch(() => auctionService.get(id), [id])
  const [bidder, setBidder] = useState<Bidder>(EMPTY_BIDDER)
  const [amount, setAmount] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)
  const [closeOpen, setCloseOpen] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [key, setKey] = useState(newIdempotencyKey)
  const nameRef = useRef<HTMLInputElement>(null)
  const [flash, setFlash] = useState(0)

  const highest = a?.highest_bid_paise ?? 0
  const minNext = Math.max(a?.base_price_paise ?? 0, highest + 100)

  useEffect(() => {
    if (a && amount === null) setAmount(highest ? highest + INCREMENTS[0] * 100 : a.base_price_paise || INCREMENTS[1] * 100)
  }, [a, amount, highest])

  useEffect(() => {
    const onFs = () => setFullscreen(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', onFs)
    return () => document.removeEventListener('fullscreenchange', onFs)
  }, [])

  if (loading && !a) return <Loader label="Opening the auction…" />
  if (error || !a) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />

  const live = a.status === 'open'
  // Recent bidders keep their donor link, so a repeat bid stays on the donor's history.
  const recent: Bidder[] = []
  for (const b of a.bids ?? []) {
    if (recent.length < 6 && !recent.some((r) => r.name === b.bidder_name)) recent.push({ name: b.bidder_name, donor_id: b.donor_id, phone: b.bidder_phone })
  }

  async function placeBid() {
    const name = bidder.name.trim()
    if (!name) {
      toast.error('Enter the bidder’s name')
      nameRef.current?.focus()
      return
    }
    if (!amount || amount < minNext) {
      toast.error(`Bid must be at least ${formatINR(minNext)}`)
      return
    }
    setBusy(true)
    try {
      const updated = await auctionService.bid(id, { bidder_name: name, amount_paise: amount, donor_id: bidder.donor_id, bidder_phone: bidder.phone }, key)
      setData(updated)
      setFlash((f) => f + 1)
      toast.success(`${name} bids ${formatINR(amount)}!`)
      setKey(newIdempotencyKey())
      setBidder(EMPTY_BIDDER)
      setAmount(amount + INCREMENTS[0] * 100)
      notifyDataChanged()
    } catch (e) {
      toast.error(errorMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="-mx-4 -mt-6 min-h-[calc(100dvh-4rem)] bg-gradient-to-b from-orange-50 via-background to-background px-4 pb-10 pt-6 dark:from-orange-950/30 lg:-mx-8 lg:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="flex items-center justify-between gap-3">
          <Link to={`/auction/${a.id}`} className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-4 w-4" /> Auction details
          </Link>
          <div className="flex items-center gap-2">
            <StatusBadge status={a.status} />
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={() => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())}
              aria-label="Toggle full screen"
            >
              {fullscreen ? <Minimize2 /> : <Maximize2 />}
            </Button>
          </div>
        </div>

        {/* Big board */}
        <motion.div layout className="hero-card relative overflow-hidden rounded-[2rem] p-6 text-center text-white shadow-lift sm:p-10">
          <div className="rangoli-pattern absolute inset-0 opacity-25 mix-blend-overlay" />
          <AnimatePresence>
            <motion.div
              key={flash}
              className="absolute inset-0 bg-white"
              initial={{ opacity: flash ? 0.5 : 0 }}
              animate={{ opacity: 0 }}
              transition={{ duration: 0.8 }}
            />
          </AnimatePresence>
          <p className="relative text-sm font-semibold uppercase tracking-[0.25em] text-white/80">{a.item_name}</p>
          <p className="relative mt-4 text-sm text-white/80">{live ? 'Current highest bid' : a.winning_bid ? 'Winning bid' : 'No bids'}</p>
          <AnimatePresence mode="popLayout">
            <motion.p
              key={highest}
              initial={{ y: 40, opacity: 0, scale: 0.8 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: -40, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 300, damping: 20 }}
              className="relative mt-1 text-5xl font-extrabold tracking-tight drop-shadow sm:text-7xl"
            >
              {highest ? <AnimatedAmount paise={highest} /> : formatINR(a.base_price_paise)}
            </motion.p>
          </AnimatePresence>
          <AnimatePresence mode="wait">
            {a.bids?.[0] && (
              <motion.p
                key={a.bids[0].id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="relative mt-3 inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-lg font-semibold ring-1 ring-white/25"
              >
                <Crown className="h-5 w-5 text-yellow-200" /> {a.bids[0].bidder_name}
              </motion.p>
            )}
          </AnimatePresence>
          <p className="relative mt-4 text-sm text-white/75">
            {a.bid_count ?? 0} bids · Base price {formatINR(a.base_price_paise)}
          </p>
        </motion.div>

        <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
          {/* Bid entry */}
          {live && can('auctions.bid') ? (
            <div className="space-y-4 rounded-3xl border bg-card p-5 shadow-soft">
              <p className="font-semibold">Record a bid</p>
              <div>
                <BidderInput ref={nameRef} value={bidder} onChange={setBidder} onSubmit={() => void placeBid()} />
                {recent.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {recent.map((r) => (
                      <button
                        key={r.name}
                        type="button"
                        onClick={() => setBidder(r)}
                        className={cn(
                          'inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors hover:bg-accent',
                          bidder.name === r.name ? 'bg-primary/10 text-primary ring-1 ring-primary/30' : 'bg-muted',
                        )}
                      >
                        {r.donor_id && <Link2 className="h-3 w-3" aria-label="donor" />}
                        {r.name}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <AmountInput value={amount} onChange={setAmount} size="lg" showWords />
              <div className="grid grid-cols-4 gap-2">
                {INCREMENTS.map((inc) => (
                  <motion.button
                    key={inc}
                    whileTap={{ scale: 0.92 }}
                    onClick={() => setAmount(Math.max(highest, a.base_price_paise) + inc * 100)}
                    className="rounded-xl border bg-background py-2.5 text-sm font-bold text-primary transition hover:border-primary hover:bg-primary/5"
                  >
                    +{formatINR(inc * 100)}
                  </motion.button>
                ))}
              </div>
              <Button size="lg" className="h-14 w-full text-lg" onClick={placeBid} loading={busy}>
                <Gavel className="!size-5" /> Place bid
              </Button>
              <p className="text-center text-xs text-muted-foreground">Minimum next bid {formatINR(minNext)}</p>
              {can('auctions.manage') && (a.bid_count ?? 0) > 0 && (
                <Button variant="maroon" className="w-full" onClick={() => setCloseOpen(true)}>
                  Close bidding & declare winner
                </Button>
              )}
            </div>
          ) : (
            <div className="rounded-3xl border bg-card p-6 text-center shadow-soft">
              <p className="font-semibold">{live ? 'You can watch this auction live.' : 'Bidding has ended.'}</p>
              {a.winning_bid && (
                <p className="mt-2 text-sm text-muted-foreground">
                  Won by <span className="font-semibold text-foreground">{a.winning_bid.bidder_name}</span> for {formatINR(a.winning_bid.amount_paise)}
                </p>
              )}
              <Button asChild variant="outline" className="mt-4">
                <Link to={`/auction/${a.id}`}>View details</Link>
              </Button>
            </div>
          )}

          {/* Live feed */}
          <div className="rounded-3xl border bg-card p-5 shadow-soft">
            <p className="mb-3 flex items-center gap-2 font-semibold">
              {live && <span className="h-2 w-2 animate-ping rounded-full bg-red-500" />} Bid history
            </p>
            <ul className="scrollbar-thin max-h-[420px] space-y-2 overflow-auto">
              <AnimatePresence initial={false}>
                {a.bids?.map((b, i) => (
                  <motion.li
                    key={b.id}
                    layout
                    initial={{ opacity: 0, x: 30, scale: 0.95 }}
                    animate={{ opacity: 1, x: 0, scale: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ type: 'spring', stiffness: 300, damping: 25 }}
                    className={`flex items-center gap-3 rounded-2xl p-2.5 ${i === 0 ? 'bg-amber-500/10 ring-1 ring-amber-500/30' : 'bg-muted/40'}`}
                  >
                    <Avatar name={b.bidder_name} className="h-8 w-8" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">
                        {b.bidder_name} {i === 0 && <Crown className="inline h-3.5 w-3.5 text-amber-500" />}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        {timeAgo(b.created_at)}
                        {b.donor_id && <span className="ml-1.5 inline-flex items-center gap-0.5 font-medium text-success"><Link2 className="h-3 w-3" aria-hidden /> Donor</span>}
                      </p>
                    </div>
                    <p className="text-sm font-bold tabular">{formatINR(b.amount_paise)}</p>
                  </motion.li>
                ))}
              </AnimatePresence>
              {!a.bids?.length && <p className="py-8 text-center text-sm text-muted-foreground">Waiting for the first bid…</p>}
            </ul>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={closeOpen}
        onOpenChange={setCloseOpen}
        title="Close bidding?"
        description={a.bids?.[0] ? `${a.bids[0].bidder_name} wins with ${formatINR(a.bids[0].amount_paise)}. No more bids can be added.` : undefined}
        confirmLabel="Declare winner"
        variant="maroon"
        onConfirm={async () => {
          try {
            const updated = await auctionService.close(a.id)
            setData(updated)
            celebrate()
            toast.success(`Sold to ${updated.winning_bid?.bidder_name}! 🎉`)
            notifyDataChanged()
          } catch (e) {
            toast.error(errorMessage(e))
            throw e
          }
        }}
      />
    </div>
  )
}
