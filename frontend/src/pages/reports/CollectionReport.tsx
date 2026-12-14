import { useState } from 'react'
import { motion } from 'framer-motion'
import { FileDown } from 'lucide-react'
import { toast } from 'sonner'
import { ErrorState } from '@/components/common/EmptyState'
import { CardsSkeleton } from '@/components/common/Loader'
import { AnimatedAmount, Page, riseIn, stagger } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { StatusBadge } from '@/components/common/StatusBadge'
import { BarList } from '@/components/dashboard/ExpenseChart'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Avatar } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { useFetch } from '@/hooks/useFetch'
import { downloadReport, pdfMoney } from '@/lib/pdf'
import { errorMessage } from '@/services/api'
import { reportService } from '@/services/reportService'
import { formatINR, PAYMENT_MODE_LABELS } from '@/utils/currency'
import { formatDate } from '@/utils/date'
import { RangeBar } from './Reports'

export default function CollectionReport() {
  const { festival, can } = useAuth()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const { data, loading, error, reload } = useFetch(() => reportService.collections({ date_from: from || undefined, date_to: to || undefined }), [from, to])

  const received = data?.by_status.find((s) => s.status === 'received')
  const pending = data?.by_status.find((s) => s.status === 'pending')
  const auctionTotal = data?.auctions.filter((a) => a.status === 'paid').reduce((s, a) => s + (a.amount_paise ?? 0), 0) ?? 0

  async function exportPdf() {
    if (!data || !festival) return
    try {
      await downloadReport({
        title: 'Collection report',
        festival,
        subtitle: from || to ? `Period: ${from ? formatDate(from) : 'start'} – ${to ? formatDate(to) : 'today'}` : undefined,
        summary: [
          ['Chandha received', pdfMoney(received?.amount_paise)],
          ['Receipts', String(received?.count ?? 0)],
          ['Pending verification', pdfMoney(pending?.amount_paise)],
          ['Auction income', pdfMoney(auctionTotal)],
        ],
        sections: [
          { title: 'By payment mode', columns: ['Mode', 'Count', 'Amount'], numeric: [1, 2], rows: data.by_mode.map((m) => [PAYMENT_MODE_LABELS[m.payment_mode], m.count, pdfMoney(m.amount_paise)]) },
          { title: 'By area', columns: ['Area', 'Count', 'Amount'], numeric: [1, 2], rows: data.by_area.map((a) => [a.area, a.count, pdfMoney(a.amount_paise)]) },
          { title: 'Top donors', columns: ['#', 'Donor', 'Area', 'Gifts', 'Amount'], numeric: [3, 4], rows: data.top_donors.map((d, i) => [i + 1, d.full_name, d.area ?? '', d.count, pdfMoney(d.amount_paise)]) },
          { title: 'Auctions', columns: ['Item', 'Winner', 'Status', 'Amount'], numeric: [3], rows: data.auctions.map((a) => [a.item_name, a.winner ?? '—', a.status, a.amount_paise ? pdfMoney(a.amount_paise) : '—']) },
        ],
        filename: 'collection-report.pdf',
      })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  return (
    <Page>
      <PageHeader
        backTo="/reports"
        title="Collection report"
        actions={can('reports.export') && <Button variant="outline" onClick={exportPdf} disabled={!data}><FileDown /> Export PDF</Button>}
      />
      <RangeBar from={from} to={to} onFrom={setFrom} onTo={setTo} />
      {error && !data ? (
        <ErrorState message={error} onRetry={reload} />
      ) : loading && !data ? (
        <CardsSkeleton />
      ) : data ? (
        <motion.div variants={stagger} initial="hidden" animate="show" className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: 'Chandha received', v: received?.amount_paise ?? 0, sub: `${received?.count ?? 0} receipts` },
              { label: 'Pending verification', v: pending?.amount_paise ?? 0, sub: `${pending?.count ?? 0} collections` },
              { label: 'Auction income', v: auctionTotal, sub: `${data.auctions.filter((a) => a.status === 'paid').length} paid` },
              { label: 'Average gift', v: received?.count ? Math.round(received.amount_paise / received.count) : 0, sub: 'per receipt' },
            ].map((s) => (
              <motion.div key={s.label} variants={riseIn}>
                <Card className="p-4">
                  <p className="text-xs text-muted-foreground">{s.label}</p>
                  <p className="text-xl font-bold">
                    <AnimatedAmount paise={s.v} />
                  </p>
                  <p className="text-xs text-muted-foreground">{s.sub}</p>
                </Card>
              </motion.div>
            ))}
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <motion.div variants={riseIn}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>Received by payment mode</CardTitle>
                </CardHeader>
                <CardContent>
                  <BarList empty="No money received in this period." rows={data.by_mode.map((m) => ({ label: PAYMENT_MODE_LABELS[m.payment_mode], value: m.amount_paise, sub: `${m.count} receipts` }))} />
                </CardContent>
              </Card>
            </motion.div>
            <motion.div variants={riseIn}>
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>Received by area</CardTitle>
                </CardHeader>
                <CardContent>
                  <BarList empty="No money received in this period." rows={data.by_area.map((a) => ({ label: a.area, value: a.amount_paise, sub: `${a.count} receipts` }))} />
                </CardContent>
              </Card>
            </motion.div>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <motion.div variants={riseIn}>
              <Card>
                <CardHeader>
                  <CardTitle>Top donors</CardTitle>
                </CardHeader>
                <CardContent>
                  {!data.top_donors.length && <p className="py-6 text-center text-sm text-muted-foreground">No verified Chandha in this period.</p>}
                  <ol className="space-y-2">
                    {data.top_donors.map((d, i) => (
                      <li key={d.donor_id} className="flex items-center gap-3 rounded-xl bg-muted/40 p-2.5">
                        <span className="w-6 text-center text-sm font-bold text-muted-foreground">{i + 1}</span>
                        <Avatar name={d.full_name} className="h-8 w-8" />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{d.full_name}</p>
                          <p className="text-xs text-muted-foreground">{d.area ?? '—'} · {d.count} gift{d.count === 1 ? '' : 's'}</p>
                        </div>
                        <p className="font-bold tabular">{formatINR(d.amount_paise)}</p>
                      </li>
                    ))}
                  </ol>
                </CardContent>
              </Card>
            </motion.div>
            <motion.div variants={riseIn}>
              <Card>
                <CardHeader>
                  <CardTitle>Auctions</CardTitle>
                </CardHeader>
                <CardContent className="space-y-2">
                  {data.auctions.length ? (
                    data.auctions.map((a) => (
                      <div key={a.auction_id} className="flex items-center justify-between gap-3 rounded-xl bg-muted/40 p-3 text-sm">
                        <div className="min-w-0">
                          <p className="truncate font-semibold">{a.item_name}</p>
                          <p className="text-xs text-muted-foreground">{a.winner ?? 'No winner yet'}</p>
                        </div>
                        <div className="text-right">
                          <p className="font-bold tabular">{a.amount_paise ? formatINR(a.amount_paise) : '—'}</p>
                          <StatusBadge status={a.status} />
                        </div>
                      </div>
                    ))
                  ) : (
                    <p className="text-sm text-muted-foreground">No auctions in this period.</p>
                  )}
                </CardContent>
              </Card>
            </motion.div>
          </div>
        </motion.div>
      ) : null}
    </Page>
  )
}
