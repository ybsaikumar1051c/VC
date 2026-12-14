import { motion } from 'framer-motion'
import { Crown, Trophy } from 'lucide-react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { AnimatedAmount, Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Avatar } from '@/components/ui/misc'
import { useFetch } from '@/hooks/useFetch'
import { auctionService } from '@/services/auctionService'
import { formatDate } from '@/utils/date'

export default function AuctionWinners() {
  const { data, loading, error, reload } = useFetch(() => auctionService.winners(), [])
  const sorted = [...(data ?? [])].sort((x, y) => (y.winning_bid?.amount_paise ?? 0) - (x.winning_bid?.amount_paise ?? 0))
  const total = sorted.filter((a) => a.status === 'paid').reduce((s, a) => s + (a.winning_bid?.amount_paise ?? 0), 0)

  return (
    <Page>
      <PageHeader backTo="/auction" title="Auction winners" description="Thank you to every devotee who took home the Lord’s prasadam." />
      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <CardsSkeleton count={3} />
      ) : !sorted.length ? (
        <EmptyState icon={Trophy} title="No winners yet" description="Winners appear here once an auction is closed." />
      ) : (
        <>
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="hero-card rounded-3xl p-6 text-white">
            <p className="text-sm text-white/80">Total auction income received</p>
            <p className="text-4xl font-bold">
              <AnimatedAmount paise={total} />
            </p>
          </motion.div>
          <motion.div variants={stagger} initial="hidden" animate="show" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {sorted.map((a, i) => (
              <motion.div key={a.id} variants={riseIn} whileHover={{ y: -4, rotate: i === 0 ? -0.5 : 0 }}>
                <Link to={`/auction/${a.id}`} className="relative block overflow-hidden rounded-3xl border bg-card p-5 shadow-soft hover:shadow-lift">
                  {i < 3 && (
                    <span className="absolute right-4 top-4 text-3xl" aria-label={`Rank ${i + 1}`}>
                      {['🥇', '🥈', '🥉'][i]}
                    </span>
                  )}
                  <div className="flex items-center gap-3">
                    <Avatar name={a.winning_bid?.bidder_name} className="h-12 w-12 text-sm" />
                    <div className="min-w-0">
                      <p className="flex items-center gap-1 truncate text-lg font-bold">
                        <Crown className="h-4 w-4 text-amber-500" /> {a.winning_bid?.bidder_name}
                      </p>
                      <p className="truncate text-sm text-muted-foreground">{a.item_name}</p>
                    </div>
                  </div>
                  <div className="mt-4 flex items-end justify-between">
                    <div>
                      <p className="text-2xl font-extrabold">
                        <AnimatedAmount paise={a.winning_bid?.amount_paise ?? 0} />
                      </p>
                      <p className="text-xs text-muted-foreground">{formatDate(a.auction_date)}</p>
                    </div>
                    <StatusBadge status={a.status} />
                  </div>
                </Link>
              </motion.div>
            ))}
          </motion.div>
        </>
      )}
    </Page>
  )
}
