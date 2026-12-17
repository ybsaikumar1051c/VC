import { motion } from 'framer-motion'
import { FileDown, Scale } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/common/EmptyState'
import { Loader } from '@/components/common/Loader'
import { AnimatedAmount, Page } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/hooks/useAuth'
import { useFetch } from '@/hooks/useFetch'
import { downloadReport, pdfMoney } from '@/lib/pdf'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { reportService } from '@/services/reportService'
import { formatINR } from '@/utils/currency'
import { formatDate } from '@/utils/date'

export default function BalanceSheet() {
  const { festival, can } = useAuth()
  const { data, loading, error, reload } = useFetch(() => reportService.balanceSheet(), [], { cacheKey: 'balance-sheet' })

  if (loading && !data) return <Loader />
  if (error || !data) return <ErrorState message={error ?? 'No data'} onRetry={reload} />

  const income = data.opening_paise + data.collections_paise + data.auctions_paise
  const income_rows: [string, number][] = [
    ['Opening balance', data.opening_paise],
    ['Chandha collections', data.collections_paise],
    ['Laddu & item auctions', data.auctions_paise],
  ]

  async function exportPdf() {
    if (!festival) return
    try {
      await downloadReport({
        title: 'Income & expenditure statement',
        festival,
        subtitle: `Financial period ${formatDate(festival.start_date)} – ${formatDate(festival.end_date)}`,
        summary: [
          ['Total income', pdfMoney(income)],
          ['Total expenditure', pdfMoney(data!.expenses_paise)],
          ['Closing balance', pdfMoney(data!.balance_paise)],
        ],
        sections: [
          { title: 'Income', columns: ['Head', 'Amount'], numeric: [1], rows: income_rows.map(([l, v]) => [l, pdfMoney(v)]), foot: ['Total income', pdfMoney(income)] },
          {
            title: 'Expenditure',
            columns: ['Category', 'Amount'],
            numeric: [1],
            rows: data!.expense_lines.map((l) => [l.category, pdfMoney(l.amount_paise)]),
            foot: ['Total expenditure', pdfMoney(data!.expenses_paise)],
          },
          {
            title: 'Ledger reconciliation',
            columns: ['Item', 'Amount'],
            numeric: [1],
            rows: [
              ['Sum of all credits', pdfMoney(data!.credits_paise)],
              ['Sum of all debits', pdfMoney(data!.debits_paise)],
            ],
            foot: ['Closing balance (credits − debits)', pdfMoney(data!.balance_paise)],
          },
        ],
        filename: 'balance-sheet.pdf',
      })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Page>
      <PageHeader
        backTo="/reports"
        title="Balance sheet"
        description={festival ? `${festival.name} · ${formatDate(festival.start_date)} – ${formatDate(festival.end_date)}` : undefined}
        actions={can('reports.export') && <Button variant="outline" onClick={exportPdf}><FileDown /> Export PDF</Button>}
      />

      <div className="grid gap-5 lg:grid-cols-2">
        <Statement title="Income" rows={income_rows.map(([label, value]) => ({ label, value }))} total={income} tone="credit" />
        <Statement title="Expenditure" rows={data.expense_lines.map((l) => ({ label: l.category, value: l.amount_paise, color: l.color }))} total={data.expenses_paise} tone="debit" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
        className="hero-card relative overflow-hidden rounded-3xl p-6 text-white shadow-lift sm:p-8"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <Scale className="h-8 w-8" />
            <div>
              <p className="text-sm text-white/80">Closing balance</p>
              <p className="text-4xl font-bold">
                <AnimatedAmount paise={data.balance_paise} />
              </p>
            </div>
          </div>
          <div className="space-y-1 text-sm text-white/85">
            <p className="tabular">Credits {formatINR(data.credits_paise)}</p>
            <p className="tabular">Debits {formatINR(data.debits_paise)}</p>
            <p className="text-xs text-white/70">
              {income - data.expenses_paise === data.balance_paise ? '✓ Reconciled with the ledger' : '⚠ Does not reconcile — check reversals'}
            </p>
          </div>
        </div>
      </motion.div>
    </Page>
  )
}

function Statement({ title, rows, total, tone }: { title: string; rows: { label: string; value: number; color?: string }[]; total: number; tone: 'credit' | 'debit' }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className={cn(tone === 'credit' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <table className="w-full text-sm">
          <tbody>
            {rows.map((r, i) => (
              <motion.tr key={r.label} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.05 }} className="border-b">
                <td className="py-2.5">
                  <span className="flex items-center gap-2">
                    {r.color && <span className="h-2 w-2 rounded-full" style={{ background: r.color }} />}
                    {r.label}
                  </span>
                </td>
                <td className="py-2.5 text-right font-medium tabular">{formatINR(r.value)}</td>
              </motion.tr>
            ))}
            {!rows.length && (
              <tr>
                <td className="py-4 text-muted-foreground" colSpan={2}>
                  Nothing yet
                </td>
              </tr>
            )}
          </tbody>
          <tfoot>
            <tr>
              <td className="pt-3 font-bold">Total {title.toLowerCase()}</td>
              <td className="pt-3 text-right text-base font-bold tabular">{formatINR(total)}</td>
            </tr>
          </tfoot>
        </table>
      </CardContent>
    </Card>
  )
}
