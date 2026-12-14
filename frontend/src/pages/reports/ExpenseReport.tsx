import { useState } from 'react'
import { motion } from 'framer-motion'
import { FileDown } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { AnimatedAmount, Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { BarList, ExpenseChart } from '@/components/dashboard/ExpenseChart'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { useFetch } from '@/hooks/useFetch'
import { downloadReport, pdfMoney } from '@/lib/pdf'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { reportService } from '@/services/reportService'
import { percent } from '@/utils/calculations'
import { formatINR } from '@/utils/currency'
import { formatDate } from '@/utils/date'
import { RangeBar } from './Reports'

export default function ExpenseReport() {
  const { festival, can } = useAuth()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const { data, loading, error, reload } = useFetch(() => reportService.expenses({ date_from: from || undefined, date_to: to || undefined }), [from, to])

  const paid = data?.by_category.reduce((s, c) => s + c.paid_paise, 0) ?? 0
  const committed = data?.by_category.reduce((s, c) => s + c.committed_paise, 0) ?? 0
  const budget = data?.by_category.reduce((s, c) => s + (c.budget_paise ?? 0), 0) ?? 0

  async function exportPdf() {
    if (!data || !festival) return
    try {
      await downloadReport({
        title: 'Expense report',
        festival,
        subtitle: from || to ? `Period: ${from ? formatDate(from) : 'start'} – ${to ? formatDate(to) : 'today'}` : undefined,
        summary: [
          ['Paid', pdfMoney(paid)],
          ['Awaiting approval/payment', pdfMoney(committed)],
          ['Total budget', budget ? pdfMoney(budget) : '—'],
          ['Budget used', budget ? `${percent(paid + committed, budget)}%` : '—'],
        ],
        sections: [
          {
            title: 'By category',
            columns: ['Category', 'Bills', 'Paid', 'Awaiting', 'Budget'],
            numeric: [1, 2, 3, 4],
            rows: data.by_category.map((c) => [c.name, c.count, pdfMoney(c.paid_paise), pdfMoney(c.committed_paise), c.budget_paise ? pdfMoney(c.budget_paise) : '—']),
            foot: ['Total', data.by_category.reduce((s, c) => s + c.count, 0), pdfMoney(paid), pdfMoney(committed), budget ? pdfMoney(budget) : '—'],
          },
          { title: 'Top vendors (paid)', columns: ['Vendor', 'Bills', 'Amount'], numeric: [1, 2], rows: data.top_vendors.map((v) => [v.vendor, v.count, pdfMoney(v.amount_paise)]) },
          { title: 'By status', columns: ['Status', 'Count', 'Amount'], numeric: [1, 2], rows: data.by_status.map((s) => [s.status, s.count, pdfMoney(s.amount_paise)]) },
        ],
        filename: 'expense-report.pdf',
      })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Page>
      <PageHeader backTo="/reports" title="Expense report" actions={can('reports.export') && <Button variant="outline" onClick={exportPdf} disabled={!data}><FileDown /> Export PDF</Button>} />
      <RangeBar from={from} to={to} onFrom={setFrom} onTo={setTo} />
      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <CardsSkeleton />
      ) : data ? (
        <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: 'Paid', v: paid },
              { label: 'Awaiting approval / payment', v: committed },
              { label: 'Total budget', v: budget },
              { label: 'Remaining budget', v: Math.max(0, budget - paid - committed) },
            ].map((s) => (
              <motion.div key={s.label} variants={riseIn}>
                <Card className="p-4">
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                  <p className="text-xl font-bold">
                    <AnimatedAmount paise={s.v} />
                  </p>
                </Card>
              </motion.div>
            ))}
          </div>

          <motion.div variants={riseIn}>
            <Card>
              <CardHeader>
                <CardTitle>Paid by category</CardTitle>
                <CardDescription>Sorted by amount paid</CardDescription>
              </CardHeader>
              <CardContent>
                <ExpenseChart data={data.by_category.map((c) => ({ name: c.name, amount_paise: c.paid_paise, budget_paise: c.budget_paise }))} />
              </CardContent>
            </Card>
          </motion.div>

          <div className="grid gap-5 lg:grid-cols-2">
            <motion.div variants={riseIn}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>Budget tracking</CardTitle>
                  <CardDescription>Paid + awaiting, against budget</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {data.by_category.filter((c) => c.budget_paise).length === 0 && <p className="text-sm text-muted-foreground">No budgets set. Add them under Expenses → Categories.</p>}
                  {data.by_category
                    .filter((c) => c.budget_paise)
                    .map((c) => {
                      const used = c.paid_paise + c.committed_paise
                      const over = used > (c.budget_paise ?? 0)
                      return (
                        <div key={c.category_id}>
                          <div className="mb-1 flex justify-between text-sm">
                            <span className="font-medium">{c.name}</span>
                            <span className={cn('tabular', over && 'font-semibold text-destructive')}>
                              {formatINR(used)} / {formatINR(c.budget_paise)}
                            </span>
                          </div>
                          <Progress value={percent(used, c.budget_paise!)} color={over ? 'hsl(var(--destructive))' : undefined} />
                        </div>
                      )
                    })}
                </CardContent>
              </Card>
            </motion.div>
            <motion.div variants={riseIn}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>Top vendors</CardTitle>
                </CardHeader>
                <CardContent>
                  {data.top_vendors.length ? (
                    <BarList rows={data.top_vendors.map((v) => ({ label: v.vendor, value: v.amount_paise, sub: `${v.count} bill${v.count === 1 ? '' : 's'}` }))} />
                  ) : (
                    <p className="text-sm text-muted-foreground">No paid expenses in this period.</p>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          </div>
          <motion.div variants={riseIn}>
            <Card>
              <CardHeader>
                <CardTitle>By status</CardTitle>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-3">
                {!data.by_status.length && <p className="text-sm text-muted-foreground">No expenses submitted in this period.</p>}
                {data.by_status.map((s) => (
                  <div key={s.status} className="rounded-xl bg-muted/50 px-4 py-3">
                    <StatusBadge status={s.status} />
                    <p className="mt-1 text-lg font-bold tabular">{formatINR(s.amount_paise)}</p>
                    <p className="text-xs text-muted-foreground">{s.count} bills</p>
                  </div>
                ))}
              </CardContent>
            </Card>
          </motion.div>
        </motion.div>
      ) : null}
    </Page>
  )
}
