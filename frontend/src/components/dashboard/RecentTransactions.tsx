import { motion } from 'framer-motion'
import { ArrowDownLeft, ArrowUpRight, Gavel, HandCoins, Landmark, ReceiptIndianRupee, RotateCcw } from 'lucide-react'
import { Link } from 'react-router-dom'
import { listItem, stagger } from '@/components/common/Motion'
import { cn } from '@/lib/utils'
import type { Transaction } from '@/types/transaction'
import { formatINR } from '@/utils/currency'
import { timeAgo } from '@/utils/date'

export const SOURCE_ICON = {
  collection: HandCoins,
  auction: Gavel,
  expense: ReceiptIndianRupee,
  reversal: RotateCcw,
  opening: Landmark,
} as const

export const SOURCE_LABEL: Record<string, string> = {
  collection: 'Chandha',
  auction: 'Auction',
  expense: 'Expense',
  reversal: 'Reversal',
  opening: 'Opening balance',
}

export function TransactionRow({ tx, showTime = true }: { tx: Transaction; showTime?: boolean }) {
  const Icon = SOURCE_ICON[tx.source_type]
  const credit = tx.direction === 'credit'
  return (
    <Link to={`/transactions/${tx.id}`} className="group flex items-center gap-3 rounded-xl px-2 py-2.5 transition-colors hover:bg-muted/60">
      <div
        className={cn(
          'relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105',
          credit ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/10 text-rose-600 dark:text-rose-400',
        )}
      >
        <Icon className="h-[18px] w-[18px]" />
        <span className={cn('absolute -bottom-1 -right-1 rounded-full bg-card p-0.5', credit ? 'text-emerald-600' : 'text-rose-600')}>
          {credit ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
        </span>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{tx.description}</p>
        <p className="text-xs text-muted-foreground">
          {SOURCE_LABEL[tx.source_type]}
          {showTime && <> · {timeAgo(tx.created_at)}</>}
        </p>
      </div>
      <p className={cn('shrink-0 text-sm font-semibold tabular', credit ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
        {credit ? '+' : '−'}
        {formatINR(tx.amount_paise)}
      </p>
    </Link>
  )
}

export function RecentTransactions({ items }: { items: Transaction[] }) {
  if (!items.length) return <p className="py-8 text-center text-sm text-muted-foreground">No ledger entries yet.</p>
  return (
    <motion.ul variants={stagger} initial="hidden" animate="show" className="-mx-2">
      {items.map((tx) => (
        <motion.li key={tx.id} variants={listItem}>
          <TransactionRow tx={tx} />
        </motion.li>
      ))}
    </motion.ul>
  )
}
