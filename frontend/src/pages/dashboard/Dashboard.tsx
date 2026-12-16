import { motion } from 'framer-motion'
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Clock,
  BellRing,
  Gavel,
  HandCoins,
  Handshake,
  Plus,
  ReceiptIndianRupee,
  Sparkles,
  TrendingDown,
  TrendingUp,
  UsersRound,
} from 'lucide-react'
import { Link } from 'react-router-dom'
import { CollectionChart } from '@/components/dashboard/CollectionChart'
import { ExpenseChart } from '@/components/dashboard/ExpenseChart'
import { RecentTransactions } from '@/components/dashboard/RecentTransactions'
import { SummaryCard, yearDelta } from '@/components/dashboard/SummaryCard'
import { CollectedByYear, LadduWinners, SponsorsCard, UpcomingEvents } from '@/components/dashboard/YearHighlights'
import { CardsSkeleton } from '@/components/common/Loader'
import { ErrorState } from '@/components/common/EmptyState'
import { AnimatedAmount, AnimatedCount, Page, riseIn, stagger } from '@/components/common/Motion'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { useDashboard } from '@/hooks/useDashboard'
import { useFetch } from '@/hooks/useFetch'
import { useReminders } from '@/lib/reminders'
import { reportService } from '@/services/reportService'
import { formatINR } from '@/utils/currency'
import { daysUntil, formatDate } from '@/utils/date'

function greeting() {
  const h = new Date().getHours()
  return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'
}

export default function Dashboard() {
  const { me, festival, can } = useAuth()
  const { data, daily, weekly, flowFrom, flowUntil, periodEnded, loading, error, reload } = useDashboard()
  const days = daysUntil(festival?.festival_date)
  const firstName = me?.user.full_name.split(' ')[0] ?? ''
  const { data: years } = useFetch(() => reportService.comparison(), [festival?.id], { enabled: !!festival })
  const curIdx = years?.findIndex((y) => y.is_current) ?? -1
  const last = curIdx > 0 ? years![curIdx - 1] : undefined
  const lastLabel = last ? String(last.year) : undefined
  const current = curIdx >= 0 ? years![curIdx] : undefined
  const { events, reminders } = useReminders()
  const sponsorsToConfirm = current?.sponsors?.filter((s) => s.status === 'pledged').length ?? 0

  return (
    <Page>
      <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
        <div>
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-sm font-medium text-muted-foreground">
            {greeting()}, {firstName} 🙏
          </motion.p>
          <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Festival overview</h1>
        </div>
        <div className="flex gap-2">
          {can('collections.create') && (
            <Button asChild>
              <Link to="/collections/new">
                <Plus /> Record Chandha
              </Link>
            </Button>
          )}
          {can('expenses.create') && (
            <Button asChild variant="outline" className="hidden sm:inline-flex">
              <Link to="/expenses/new">
                <ReceiptIndianRupee /> Add expense
              </Link>
            </Button>
          )}
        </div>
      </div>

      {error && !data ? (
        <Card>
          <ErrorState message={error} onRetry={reload} />
        </Card>
      ) : loading && !data ? (
        <>
          <Skeleton className="h-52 w-full rounded-3xl" />
          <CardsSkeleton />
        </>
      ) : data ? (
        <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-6">
          {/* Hero balance */}
          <motion.div variants={riseIn} className="hero-card relative overflow-hidden rounded-3xl p-6 text-white shadow-lift sm:p-8">
            <div className="rangoli-pattern absolute inset-0 opacity-30 mix-blend-overlay" />
            <motion.div
              className="absolute -right-16 -top-16 h-64 w-64 rounded-full border-[24px] border-white/10"
              animate={{ rotate: 360 }}
              transition={{ duration: 60, repeat: Infinity, ease: 'linear' }}
            />
            <div className="relative grid gap-6 md:grid-cols-[1.4fr_1fr] md:items-end">
              <div>
                <p className="flex items-center gap-2 text-sm font-medium text-white/80">
                  <Sparkles className="h-4 w-4" /> Available balance
                </p>
                <p className="mt-2 text-4xl font-bold tracking-tight drop-shadow-sm sm:text-5xl">
                  <AnimatedAmount paise={data.totals.balance_paise} />
                </p>
                <p className="mt-2 text-sm text-white/75">Calculated live from {formatINR(data.totals.credits_paise)} in and {formatINR(data.totals.debits_paise)} out — never edited by hand.</p>
                <div className="mt-5 flex flex-wrap gap-3">
                  <HeroPill icon={ArrowDownLeft} label="Total in" paise={data.totals.credits_paise} />
                  <HeroPill icon={ArrowUpRight} label="Total out" paise={data.totals.debits_paise} />
                </div>
              </div>
              <div className="rounded-2xl bg-white/12 p-4 backdrop-blur-md ring-1 ring-white/20">
                {days !== null && days >= 0 ? (
                  <>
                    <p className="text-xs font-semibold uppercase tracking-wider text-white/75">{days === 0 ? 'It’s festival day!' : 'Countdown to festival'}</p>
                    <p className="mt-1 text-3xl font-bold">
                      {days === 0 ? '🪔 Ganpati Bappa Morya' : (
                        <>
                          <AnimatedCount value={days} /> <span className="text-lg font-semibold text-white/80">day{days === 1 ? '' : 's'}</span>
                        </>
                      )}
                    </p>
                    <p className="text-sm text-white/75">{formatDate(festival?.festival_date)}</p>
                  </>
                ) : (
                  <>
                    <p className="text-xs font-semibold uppercase tracking-wider text-white/75">Financial period</p>
                    <p className="mt-1 text-lg font-semibold">
                      {formatDate(festival?.start_date)} – {formatDate(festival?.end_date)}
                    </p>
                  </>
                )}
                <div className="mt-4 grid grid-cols-2 gap-2">
                  {can('auctions.bid') && (
                    <Link to="/auction" className="flex items-center justify-center gap-1.5 rounded-xl bg-white/90 px-3 py-2 text-xs font-semibold text-orange-700 transition hover:bg-white">
                      <Gavel className="h-3.5 w-3.5" /> Auction
                    </Link>
                  )}
                  <Link to={last ? '/reports/compare' : '/reports'} className="flex items-center justify-center gap-1.5 rounded-xl bg-white/15 px-3 py-2 text-xs font-semibold transition hover:bg-white/25">
                    {last ? `vs ${last.year}` : 'Reports'} <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                </div>
              </div>
            </div>
          </motion.div>

          {/* Summary tiles */}
          <motion.div variants={stagger} className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
            <SummaryCard label="Chandha collected" paise={data.totals.collections_paise} icon={HandCoins} tone="saffron" to="/collections?status=received" hint={<><AnimatedCount value={data.totals.donor_count} /> donors</>} delta={yearDelta(data.totals.collections_paise, last?.collections_paise, lastLabel)} />
            <SummaryCard label="Auction income" paise={data.totals.auctions_paise} icon={Gavel} tone="violet" to="/auction" hint={data.totals.open_auctions ? `${data.totals.open_auctions} auction open now` : 'No auction open'} delta={yearDelta(data.totals.auctions_paise, last?.auctions_paise, lastLabel)} />
            <SummaryCard label="Expenses paid" paise={data.totals.debits_paise} icon={TrendingDown} tone="rose" to="/expenses?status=paid" hint={`${data.totals.pending_expenses_count} awaiting approval/payment`} delta={yearDelta(data.totals.debits_paise, last?.expenses_paise, lastLabel, false)} />
            <SummaryCard
              label="Pending Chandha"
              paise={data.totals.pending_collections_paise}
              icon={Clock}
              tone="blue"
              to="/collections?status=pending"
              hint={`${data.totals.pending_collections_count} Chandha${data.totals.pending_collections_count === 1 ? '' : 's'} not collected yet`}
            />
          </motion.div>

          {/* Every year + what's coming up */}
          <div className="grid gap-4 lg:grid-cols-3">
            <motion.div variants={riseIn} className="lg:col-span-2">
              {years && years.length ? <CollectedByYear years={years} /> : <Skeleton className="h-full min-h-64 w-full rounded-2xl" />}
            </motion.div>
            <motion.div variants={riseIn}>
              <UpcomingEvents events={events} festivalDate={festival?.festival_date} />
            </motion.div>
          </div>

          {/* Charts */}
          <div className="grid gap-4 lg:grid-cols-3">
            <motion.div variants={riseIn} className="lg:col-span-2">
              <Card className="h-full">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <TrendingUp className="h-4 w-4 text-primary" />{' '}
                    {flowFrom && flowUntil ? 'Cash flow over the festival' : `Cash flow, ${periodEnded ? 'final 30 days of the festival' : 'last 30 days'}`}
                  </CardTitle>
                  <CardDescription>
                    {flowFrom && flowUntil
                      ? `${weekly ? 'Weekly' : 'Daily'} money in and out from the ledger, ${formatDate(flowFrom)} – ${formatDate(flowUntil)}`
                      : 'Daily money in (credits) and out (debits) from the ledger'}
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <CollectionChart data={daily} weekly={weekly} />
                </CardContent>
              </Card>
            </motion.div>
            <motion.div variants={riseIn}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>Spend by category</CardTitle>
                  <CardDescription>Paid expenses only</CardDescription>
                </CardHeader>
                <CardContent>
                  <ExpenseChart data={data.expense_by_category.slice(0, 6)} />
                </CardContent>
              </Card>
            </motion.div>
          </div>

          {/* Laddu winners and sponsors, every year */}
          <div className="grid gap-4 lg:grid-cols-2">
            <motion.div variants={riseIn}>
              <LadduWinners years={years ?? []} />
            </motion.div>
            <motion.div variants={riseIn}>
              <SponsorsCard year={current} lastYear={last} />
            </motion.div>
          </div>

          {/* Activity */}
          <div className="grid gap-4 lg:grid-cols-3">
            <motion.div variants={riseIn} className="lg:col-span-2">
              <Card>
                <CardHeader className="flex-row items-center justify-between">
                  <div>
                    <CardTitle>Recent ledger entries</CardTitle>
                    <CardDescription>Every rupee in and out, in order</CardDescription>
                  </div>
                  <Button asChild variant="ghost" size="sm">
                    <Link to="/transactions">
                      View all <ArrowRight />
                    </Link>
                  </Button>
                </CardHeader>
                <CardContent>
                  <RecentTransactions items={data.recent_transactions} />
                </CardContent>
              </Card>
            </motion.div>
            <motion.div variants={riseIn}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>Needs attention</CardTitle>
                  <CardDescription>Tasks waiting on the committee</CardDescription>
                </CardHeader>
                <CardContent className="space-y-2">
                  <TaskLink
                    to="/collections?status=pending"
                    icon={HandCoins}
                    title="Pending Chandha"
                    count={data.totals.pending_collections_count}
                    amount={data.totals.pending_collections_paise}
                    show={can('collections.create')}
                  />
                  <TaskLink to="/expenses?status=pending" icon={ReceiptIndianRupee} title="Approve / pay expenses" count={data.totals.pending_expenses_count} amount={data.totals.pending_expenses_paise} show={can('expenses.approve') || can('expenses.pay')} />
                  <TaskLink to="/auction" icon={Gavel} title="Open auctions" count={data.totals.open_auctions} show />
                  <TaskLink to="/donors?given=no&sort=last_year" icon={UsersRound} title="Donors not given yet" count={data.totals.donor_count - (current?.giver_count ?? 0)} show={!!current} />
                  <TaskLink to="/sponsors" icon={Handshake} title="Sponsors to confirm" count={sponsorsToConfirm} show />
                  <TaskLink to="/events" icon={BellRing} title="Reminders due" count={reminders.length} show />
                </CardContent>
              </Card>
            </motion.div>
          </div>
        </motion.div>
      ) : null}
    </Page>
  )
}

function HeroPill({ icon: Icon, label, paise }: { icon: typeof ArrowDownLeft; label: string; paise: number }) {
  return (
    <div className="flex items-center gap-2 rounded-full bg-white/15 py-1.5 pl-1.5 pr-4 ring-1 ring-white/20 backdrop-blur">
      <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20">
        <Icon className="h-4 w-4" />
      </span>
      <span className="text-xs text-white/80">{label}</span>
      <span className="text-sm font-semibold">
        <AnimatedAmount paise={paise} compact />
      </span>
    </div>
  )
}

function TaskLink({ to, icon: Icon, title, count, amount, show }: { to: string; icon: typeof Clock; title: string; count: number; amount?: number; show: boolean }) {
  if (!show) return null
  return (
    <Link to={to} className="group flex items-center gap-3 rounded-xl border bg-background/50 p-3 transition hover:border-primary/40 hover:bg-accent/40">
      <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium">{title}</p>
        {amount !== undefined && amount > 0 && <p className="text-xs text-muted-foreground tabular">{formatINR(amount)}</p>}
      </div>
      <span className={`rounded-full px-2.5 py-0.5 text-sm font-bold tabular ${count ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>{count}</span>
      <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-1" />
    </Link>
  )
}
