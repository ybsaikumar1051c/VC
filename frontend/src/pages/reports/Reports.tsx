import { motion } from 'framer-motion'
import { DatePicker } from '@/components/forms/DatePicker'
import { ArrowRight, CalendarRange, FileBarChart, HandCoins, ReceiptIndianRupee, Scale } from 'lucide-react'
import { Link } from 'react-router-dom'
import { ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { AnimatedAmount, Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { Card } from '@/components/ui/card'
import { useFetch } from '@/hooks/useFetch'
import { reportService } from '@/services/reportService'

const REPORTS = [
  { to: '/reports/collections', title: 'Collection report', description: 'Chandha by status, payment mode, area and top donors, plus auction results.', icon: HandCoins, tone: 'from-orange-500 to-amber-500' },
  { to: '/reports/expenses', title: 'Expense report', description: 'Spending against budget per category, approval status and top vendors.', icon: ReceiptIndianRupee, tone: 'from-rose-500 to-pink-500' },
  { to: '/reports/compare', title: 'Compare years', description: 'This year against earlier years: Chandha, auctions, spending by category and returning donors.', icon: CalendarRange, tone: 'from-sky-500 to-indigo-500' },
  { to: '/reports/balance-sheet', title: 'Balance sheet', description: 'Income and expenditure statement from the ledger, ready to present at the committee meeting.', icon: Scale, tone: 'from-emerald-500 to-teal-500' },
]

export default function Reports() {
  const { data, loading, error, reload } = useFetch(() => reportService.balanceSheet(), [], { cacheKey: 'balance-sheet' })
  return (
    <Page>
      <PageHeader title="Reports" description="Share-ready financial reports, calculated from the ledger. Export any of them to PDF." />
      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <CardsSkeleton count={4} />
      ) : data ? (
        <motion.div variants={stagger} initial="hidden" animate="show" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[
            { label: 'Opening balance', value: data.opening_paise },
            { label: 'Chandha (net)', value: data.collections_paise },
            { label: 'Auctions (net)', value: data.auctions_paise },
            { label: 'Expenses (net)', value: data.expenses_paise },
          ].map((s) => (
            <motion.div key={s.label} variants={riseIn}>
              <Card className="p-4">
                <p className="text-xs font-medium text-muted-foreground">{s.label}</p>
                <p className="text-xl font-bold">
                  <AnimatedAmount paise={s.value} />
                </p>
              </Card>
            </motion.div>
          ))}
        </motion.div>
      ) : null}

      <motion.div variants={stagger} initial="hidden" animate="show" className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {REPORTS.map((r) => (
          <motion.div key={r.to} variants={riseIn} whileHover={{ y: -5 }}>
            <Link to={r.to} className="group flex h-full flex-col rounded-3xl border bg-card p-6 shadow-soft transition-shadow hover:shadow-lift">
              <div className={`mb-4 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br ${r.tone} text-white shadow-md transition-transform group-hover:scale-110 group-hover:-rotate-6`}>
                <r.icon className="h-6 w-6" />
              </div>
              <h3 className="text-lg font-semibold">{r.title}</h3>
              <p className="mt-1 flex-1 text-sm text-muted-foreground">{r.description}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-semibold text-primary">
                Open report <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          </motion.div>
        ))}
      </motion.div>

      <Card className="flex items-start gap-3 p-5 text-sm">
        <FileBarChart className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <p className="text-muted-foreground">
          Every figure comes from the ledger, never from a hand-edited total. Reversed entries net to zero, and pending collections or unpaid expenses are not counted as money received or spent.
        </p>
      </Card>
    </Page>
  )
}

export function RangeBar({ from, to, onFrom, onTo }: { from: string; to: string; onFrom: (v: string) => void; onTo: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-muted-foreground">Period</span>
      <DatePicker value={from} onChange={onFrom} max={to || undefined} clearable size="sm" placeholder="Start" className="w-40" aria-label="From" />
      <span className="text-muted-foreground">to</span>
      <DatePicker value={to} onChange={onTo} min={from || undefined} clearable size="sm" placeholder="End" className="w-40" aria-label="To" />
      {(from || to) && (
        <button
          onClick={() => {
            onFrom('')
            onTo('')
          }}
          className="text-xs font-medium text-primary hover:underline"
        >
          Clear
        </button>
      )}
    </div>
  )
}
