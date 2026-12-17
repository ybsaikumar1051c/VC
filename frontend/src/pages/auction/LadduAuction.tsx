import { useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { motion } from 'framer-motion'
import { Crown, Gavel, Plus, Radio, Trophy } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { toast } from 'sonner'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { AnimatedAmount, Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { AmountInput } from '@/components/forms/AmountInput'
import { DatePicker } from '@/components/forms/DatePicker'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { Field, Tabs } from '@/components/ui/misc'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { usePermissions } from '@/hooks/usePermissions'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { auctionService } from '@/services/auctionService'
import type { AuctionStatus } from '@/types/auction'
import { newIdempotencyKey } from '@/utils/calculations'
import { formatINR } from '@/utils/currency'
import { formatDate, todayISO } from '@/utils/date'

export default function LadduAuction() {
  const [status, setStatus] = useState<AuctionStatus | ''>('')
  const [creating, setCreating] = useState(false)
  const { can } = usePermissions()
  const { data, loading, error, reload } = useFetch(() => auctionService.list({ status, page_size: 50 }), [status], { cacheKey: 'auctions' })

  return (
    <Page>
      <PageHeader
        title="Laddu auction"
        description="Run the auction live, record every bid, and post the winner’s payment to the ledger."
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/auction/winners">
                <Trophy /> Winners
              </Link>
            </Button>
            {can('auctions.manage') && (
              <Button onClick={() => setCreating(true)}>
                <Plus /> New auction
              </Button>
            )}
          </>
        }
      />
      <Tabs
        id="auction-status"
        value={status}
        onChange={setStatus}
        options={[
          { value: '', label: 'All' },
          { value: 'open', label: 'Live' },
          { value: 'closed', label: 'Awaiting payment' },
          { value: 'paid', label: 'Paid' },
          { value: 'carried_forward', label: 'Pays next year' },
          { value: 'cancelled', label: 'Cancelled' },
        ]}
      />

      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <CardsSkeleton count={3} />
      ) : !data?.items.length ? (
        <EmptyState
          icon={Gavel}
          title="No auctions here"
          description="Create an auction for the Ganesh laddu or any other item to start taking bids."
          action={can('auctions.manage') && <Button onClick={() => setCreating(true)}><Plus /> New auction</Button>}
        />
      ) : (
        <motion.div key={status} variants={stagger} initial="hidden" animate="show" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.items.map((a) => {
            const live = a.status === 'open'
            const amount = a.winning_bid?.amount_paise ?? a.highest_bid_paise ?? 0
            return (
              <motion.div key={a.id} variants={riseIn} whileHover={{ y: -4 }} className="h-full">
                <Link
                  to={`/auction/${a.id}`}
                  className={cn(
                    'group relative flex h-full flex-col overflow-hidden rounded-3xl border bg-card p-5 shadow-soft transition-shadow hover:shadow-lift',
                    live && 'ring-2 ring-primary/40',
                  )}
                >
                  {live && <div className="hero-card absolute inset-x-0 top-0 h-1.5" />}
                  <div className="flex items-start justify-between gap-3">
                    <motion.div
                      className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-300 to-orange-500 text-2xl shadow-md"
                      animate={live ? { rotate: [0, -8, 8, 0] } : undefined}
                      transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 1.5 }}
                    >
                      🟠
                    </motion.div>
                    <StatusBadge status={a.status} />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold leading-tight">{a.item_name}</h3>
                  <p className="text-xs text-muted-foreground">
                    {a.carried_from_auction_id
                      ? `From last year · bid ${formatINR(a.carried_principal_paise ?? 0)} + interest ${formatINR(a.carried_interest_paise ?? 0)}`
                      : `${formatDate(a.auction_date)} · Base ${formatINR(a.base_price_paise)}`}
                  </p>
                  <div className="mt-4 flex-1 rounded-2xl bg-muted/50 p-3">
                    <p className="text-xs font-medium text-muted-foreground">{a.winning_bid ? 'Winning bid' : 'Highest bid'}</p>
                    <p className="text-2xl font-bold">{amount ? <AnimatedAmount paise={amount} /> : <span className="text-muted-foreground">No bids yet</span>}</p>
                    {(a.winning_bid?.bidder_name ?? a.highest_bidder) && (
                      <p className="mt-0.5 flex items-center gap-1 text-sm font-medium">
                        <Crown className="h-3.5 w-3.5 text-amber-500" /> {a.winning_bid?.bidder_name ?? a.highest_bidder}
                      </p>
                    )}
                  </div>
                  <div className="mt-4 flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">
                      {a.bid_count ?? 0} bid{a.bid_count === 1 ? '' : 's'}
                    </span>
                    {live && can('auctions.bid') && (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                        <Radio className="h-4 w-4 animate-pulse" /> Go live
                      </span>
                    )}
                  </div>
                </Link>
              </motion.div>
            )
          })}
        </motion.div>
      )}

      <CreateAuctionDialog open={creating} onOpenChange={setCreating} />
    </Page>
  )
}

const schema = z.object({
  item_name: z.string().trim().min(2, 'Item name is required').max(120),
  description: z.string().trim().max(500),
  base_price_paise: z.number().int().min(0).nullable(),
  auction_date: z.string().min(1, 'Pick a date'),
})
type Values = z.infer<typeof schema>

function CreateAuctionDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const navigate = useNavigate()
  const [key] = useState(newIdempotencyKey)
  const { register, control, handleSubmit, formState } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: { item_name: 'Ganesh Laddu', description: '', base_price_paise: null, auction_date: todayISO() },
  })
  const onSubmit = handleSubmit(async (v) => {
    try {
      const a = await auctionService.create(
        { item_name: v.item_name, description: v.description || null, base_price_paise: v.base_price_paise ?? 0, auction_date: v.auction_date },
        key,
      )
      toast.success('Auction created — bidding is open')
      notifyDataChanged()
      onOpenChange(false)
      navigate(`/auction/${a.id}/live`)
    } catch (e) {
      toast.error(errorMessage(e))
    }
  })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title="New auction"
      description="Bidding opens as soon as you create it."
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={onSubmit} loading={formState.isSubmitting}>
            Create & go live
          </Button>
        </>
      }
    >
      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <Field label="Item" required error={formState.errors.item_name?.message}>
          <Input {...register('item_name')} />
        </Field>
        <Field label="Description">
          <Textarea placeholder="e.g. 21 kg laddu offered to Ganapati on day 1" {...register('description')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Base price" hint="Minimum opening bid">
            <Controller control={control} name="base_price_paise" render={({ field }) => <AmountInput value={field.value} onChange={field.onChange} showWords={false} />} />
          </Field>
          <Field label="Auction date" required error={formState.errors.auction_date?.message}>
            <Controller control={control} name="auction_date" render={({ field }) => <DatePicker value={field.value} onChange={field.onChange} onBlur={field.onBlur} />} />
          </Field>
        </div>
      </form>
    </Dialog>
  )
}
