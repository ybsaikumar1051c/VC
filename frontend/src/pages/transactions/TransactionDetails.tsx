import { useState } from 'react'
import { motion } from 'framer-motion'
import { ArrowDownLeft, ArrowUpRight, ExternalLink, Lock, RotateCcw } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ErrorState } from '@/components/common/EmptyState'
import { Loader } from '@/components/common/Loader'
import { Page } from '@/components/common/Motion'
import { DetailRow, PageHeader } from '@/components/common/PageHeader'
import { SOURCE_LABEL } from '@/components/dashboard/RecentTransactions'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { transactionService } from '@/services/transactionService'
import { formatINR, PAYMENT_MODE_LABELS } from '@/utils/currency'
import { formatDate, formatDateTime } from '@/utils/date'

const SOURCE_ROUTE: Record<string, string> = { collection: '/collections', auction: '/auction', expense: '/expenses' }

export default function TransactionDetails() {
  const { id = '' } = useParams()
  const { can } = useAuth()
  const { data: t, loading, error, reload } = useFetch(() => transactionService.get(id), [id])
  const [reverseOpen, setReverseOpen] = useState(false)

  if (loading && !t) return <Loader />
  if (error || !t) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />

  const credit = t.direction === 'credit'
  const canReverse = can('transactions.reverse') && t.source_type !== 'reversal' && !t.reversed_by

  return (
    <Page>
      <PageHeader
        backTo="/transactions"
        eyebrow={t.reference}
        title="Ledger entry"
        actions={
          canReverse && (
            <Button variant="outline" onClick={() => setReverseOpen(true)}>
              <RotateCcw /> Reverse entry
            </Button>
          )
        }
      />

      <motion.div
        initial={{ opacity: 0, scale: 0.98 }}
        animate={{ opacity: 1, scale: 1 }}
        className={cn(
          'relative overflow-hidden rounded-3xl p-6 text-white shadow-lift sm:p-8',
          credit ? 'bg-gradient-to-br from-emerald-500 to-teal-700' : 'bg-gradient-to-br from-rose-500 to-red-700',
        )}
      >
        <div className="rangoli-pattern absolute inset-0 opacity-20 mix-blend-overlay" />
        <div className="relative flex items-center gap-4">
          <motion.div
            initial={{ rotate: -90, scale: 0 }}
            animate={{ rotate: 0, scale: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 16, delay: 0.1 }}
            className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20"
          >
            {credit ? <ArrowDownLeft className="h-7 w-7" /> : <ArrowUpRight className="h-7 w-7" />}
          </motion.div>
          <div className="min-w-0">
            <p className="text-sm text-white/80">{credit ? 'Credit · money in' : 'Debit · money out'}</p>
            <p className={cn('text-4xl font-bold tabular', t.reversed_by && 'line-through decoration-2 opacity-80')}>
              {credit ? '+' : '−'}
              {formatINR(t.amount_paise)}
            </p>
            <p className="truncate text-white/90">{t.description}</p>
          </div>
        </div>
      </motion.div>

      {t.reversed_by && (
        <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex items-start gap-3 rounded-2xl border border-amber-400/40 bg-amber-500/10 p-4 text-sm">
          <RotateCcw className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <div>
            <p className="font-semibold">This entry was reversed on {formatDateTime(t.reversed_by.created_at)}</p>
            <p className="text-muted-foreground">{t.reversed_by.description}</p>
            <Link to={`/transactions/${t.reversed_by.id}`} className="font-medium text-primary hover:underline">
              View reversal entry →
            </Link>
          </div>
        </motion.div>
      )}
      {t.original && (
        <div className="flex items-start gap-3 rounded-2xl border bg-muted/40 p-4 text-sm">
          <RotateCcw className="mt-0.5 h-4 w-4 shrink-0" />
          <div>
            <p className="font-semibold">Reverses: {t.original.description}</p>
            <Link to={`/transactions/${t.original.id}`} className="font-medium text-primary hover:underline">
              View original entry ({formatINR(t.original.amount_paise)}) →
            </Link>
          </div>
        </div>
      )}

      <div className="grid gap-5 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Entry details</CardTitle>
          </CardHeader>
          <CardContent>
            <dl className="divide-y">
              <DetailRow label="Type">
                <Badge variant="muted">{SOURCE_LABEL[t.source_type]}</Badge>
              </DetailRow>
              <DetailRow label="Reference">
                <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{t.reference}</code>
              </DetailRow>
              <DetailRow label="Date">{formatDate(t.transaction_date)}</DetailRow>
              <DetailRow label="Recorded at">{formatDateTime(t.created_at)}</DetailRow>
              <DetailRow label="Recorded by">{t.creator?.full_name ?? 'System'}</DetailRow>
              <DetailRow label="Payment mode">{t.payment_mode ? PAYMENT_MODE_LABELS[t.payment_mode] : '—'}</DetailRow>
              {t.source && t.source_kind && (
                <DetailRow label="Source record">
                  <Link to={`${SOURCE_ROUTE[t.source_kind]}/${t.source_id}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                    Open {SOURCE_LABEL[t.source_kind].toLowerCase()} <ExternalLink className="h-3.5 w-3.5" />
                  </Link>
                </DetailRow>
              )}
            </dl>
          </CardContent>
        </Card>
        <Card className="self-start">
          <CardContent className="space-y-2 pt-5 text-sm">
            <p className="flex items-center gap-2 font-semibold">
              <Lock className="h-4 w-4 text-primary" /> Tamper-proof
            </p>
            <p className="text-muted-foreground">
              Ledger entries can’t be edited or deleted, even by admins. The unique reference stops the same receipt or payment from being posted twice. To fix a mistake, post a reversal: the original stays visible and the balance corrects itself.
            </p>
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={reverseOpen}
        onOpenChange={setReverseOpen}
        title="Reverse this entry?"
        description={`Posts a ${credit ? 'debit' : 'credit'} of ${formatINR(t.amount_paise)} that cancels this entry. The original stays in the ledger and the source record is marked reversed.`}
        confirmLabel="Post reversal"
        variant="destructive"
        reasonLabel="Why is this being reversed?"
        reasonPlaceholder="e.g. Amount entered twice / cheque bounced"
        onConfirm={async (reason) => {
          try {
            await transactionService.reverse(t.id, reason)
            toast.success('Reversal posted. Balance updated.')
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
