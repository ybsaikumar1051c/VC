import { useState } from 'react'
import { ArrowLeftRight, Download, FileDown, RotateCcw } from 'lucide-react'
import { toast } from 'sonner'
import { DataTable, type Column } from '@/components/common/DataTable'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { AnimatedAmount, Page } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { SearchBar } from '@/components/common/SearchBar'
import { SOURCE_ICON, SOURCE_LABEL, TransactionRow } from '@/components/dashboard/RecentTransactions'
import { DatePicker } from '@/components/forms/DatePicker'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Select } from '@/components/ui/select'
import { Tabs } from '@/components/ui/misc'
import { useAuth } from '@/hooks/useAuth'
import { useFetch } from '@/hooks/useFetch'
import { fetchAllPages, useDebounced, usePagination } from '@/hooks/usePagination'
import { downloadCSV, rupees } from '@/lib/csv'
import { downloadReport, pdfMoney } from '@/lib/pdf'
import { cn } from '@/lib/utils'
import { errorMessage } from '@/services/api'
import { dashboardService } from '@/services/dashboardService'
import { transactionService } from '@/services/transactionService'
import type { Direction, SourceType, Transaction } from '@/types/transaction'
import { formatINR, PAYMENT_MODE_LABELS } from '@/utils/currency'
import { formatDate, formatDateTime } from '@/utils/date'

/** The local calendar day of a timestamp (created_at is UTC). */
function localDay(iso: string): string {
  const d = new Date(iso)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function Transactions() {
  const { festival, can } = useAuth()
  const [direction, setDirection] = useState<Direction | ''>('')
  const [source, setSource] = useState<SourceType | ''>('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const filters = { direction, source_type: source, search: q, date_from: from, date_to: to }
  const { page, setPage, pageSize, setPageSize } = usePagination(JSON.stringify(filters), 'ledger', 20)
  const balance = useFetch(() => dashboardService.balance(), [], { cacheKey: 'balance' })
  const { data, loading, error, refreshing, reload } = useFetch(() => transactionService.list({ ...filters, page, page_size: pageSize }), [direction, source, q, from, to, page, pageSize], { cacheKey: 'ledger' })

  async function fetchAll() {
    return fetchAllPages<Transaction>((p, size) => transactionService.list({ ...filters, page: p, page_size: size }))
  }

  async function exportCsv() {
    try {
      const rows = await fetchAll()
      downloadCSV(
        'ledger.csv',
        ['Date', 'Time', 'Reference', 'Type', 'Description', 'Mode', 'Credit (Rs)', 'Debit (Rs)', 'Recorded by', 'Reversed'],
        rows.map((t) => [t.transaction_date, formatDateTime(t.created_at), t.reference, SOURCE_LABEL[t.source_type], t.description, t.payment_mode ? PAYMENT_MODE_LABELS[t.payment_mode] : '',
          t.direction === 'credit' ? rupees(t.amount_paise) : '', t.direction === 'debit' ? rupees(t.amount_paise) : '', t.creator?.full_name, t.reversed_by ? 'Yes' : '']),
      )
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  async function exportPdf() {
    if (!festival) return
    try {
      const rows = (await fetchAll()).reverse()
      let running = 0
      await downloadReport({
        title: 'Ledger statement',
        festival,
        summary: balance.data
          ? [['Total credits', pdfMoney(balance.data.credits_paise)], ['Total debits', pdfMoney(balance.data.debits_paise)], ['Balance', pdfMoney(balance.data.balance_paise)], ['Entries', String(balance.data.entry_count)]]
          : undefined,
        sections: [
          {
            title: 'All entries (oldest first)',
            columns: ['Date', 'Description', 'Type', 'Credit', 'Debit', 'Balance'],
            numeric: [3, 4, 5],
            rows: rows.map((t) => {
              running += t.direction === 'credit' ? t.amount_paise : -t.amount_paise
              return [formatDate(t.transaction_date), t.description, SOURCE_LABEL[t.source_type], t.direction === 'credit' ? pdfMoney(t.amount_paise) : '', t.direction === 'debit' ? pdfMoney(t.amount_paise) : '', pdfMoney(running)]
            }),
          },
        ],
        filename: 'ledger-statement.pdf',
      })
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const columns: Column<Transaction>[] = [
    {
      key: 'desc',
      header: 'Entry',
      cell: (t) => {
        const Icon = SOURCE_ICON[t.source_type]
        return (
          <div className="flex items-center gap-3">
            <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', t.direction === 'credit' ? 'bg-emerald-500/10 text-emerald-600' : 'bg-rose-500/10 text-rose-600')}>
              <Icon className="h-4 w-4" />
            </span>
            <div className="min-w-0">
              <p className={cn('truncate font-medium', t.reversed_by && 'text-muted-foreground line-through')}>{t.description}</p>
              <p className="truncate text-xs text-muted-foreground">{t.reference}</p>
            </div>
          </div>
        )
      },
    },
    {
      key: 'type',
      header: 'Type',
      cell: (t) => (
        <div className="flex flex-wrap gap-1">
          <Badge variant="muted">{SOURCE_LABEL[t.source_type]}</Badge>
          {t.reversed_by && (
            <Badge variant="warning">
              <RotateCcw /> Reversed
            </Badge>
          )}
        </div>
      ),
    },
    {
      key: 'date',
      header: 'Date',
      cell: (t) =>
        t.transaction_date && t.transaction_date !== localDay(t.created_at) ? (
          // Booked on an earlier day than it was entered (e.g. a bill paid in September, recorded later).
          <span className="whitespace-nowrap text-muted-foreground">
            {formatDate(t.transaction_date)}
            <span className="block text-xs">{`recorded ${formatDate(t.created_at)}`}</span>
          </span>
        ) : (
          <span className="whitespace-nowrap text-muted-foreground">{formatDateTime(t.created_at)}</span>
        ),
    },
    {
      key: 'credit',
      header: 'Credit',
      align: 'right',
      cell: (t) => (t.direction === 'credit' ? <span className="font-semibold text-emerald-600 tabular dark:text-emerald-400">+{formatINR(t.amount_paise)}</span> : null),
    },
    {
      key: 'debit',
      header: 'Debit',
      align: 'right',
      cell: (t) => (t.direction === 'debit' ? <span className="font-semibold text-rose-600 tabular dark:text-rose-400">−{formatINR(t.amount_paise)}</span> : null),
    },
  ]

  return (
    <Page>
      <PageHeader
        title="Ledger"
        description="The single record of every rupee in and out. Entries are never edited or deleted — corrections appear as reversals."
        actions={
          <>
            <Button variant="outline" onClick={exportCsv}>
              <Download /> CSV
            </Button>
            {can('reports.export') && (
              <Button variant="outline" onClick={exportPdf}>
                <FileDown /> PDF statement
              </Button>
            )}
          </>
        }
      />

      {balance.data && (
        <div className="grid grid-cols-3 gap-3">
          {[
            { label: 'Credits', value: balance.data.credits_paise, cls: 'text-emerald-600 dark:text-emerald-400' },
            { label: 'Debits', value: balance.data.debits_paise, cls: 'text-rose-600 dark:text-rose-400' },
            { label: 'Balance', value: balance.data.balance_paise, cls: 'text-primary' },
          ].map((s) => (
            <Card key={s.label} className="p-4">
              <p className="text-xs font-medium text-muted-foreground">{s.label}</p>
              <p className={cn('text-lg font-bold sm:text-2xl', s.cls)}>
                <AnimatedAmount paise={s.value} />
              </p>
            </Card>
          ))}
        </div>
      )}

      <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
        <Tabs
          id="tx-direction"
          value={direction}
          onChange={setDirection}
          options={[
            { value: '', label: 'All' },
            { value: 'credit', label: 'Money in' },
            { value: 'debit', label: 'Money out' },
          ]}
        />
        <div className="flex flex-wrap gap-2">
          <SearchBar value={search} onChange={setSearch} placeholder="Search description, reference or amount" />
          <Select
            value={source}
            onValueChange={(v) => setSource(v as SourceType | '')}
            className="w-40"
            aria-label="Type"
            options={[{ value: '', label: 'All types' }, ...Object.entries(SOURCE_LABEL).map(([v, l]) => ({ value: v, label: l }))]}
          />
          <DatePicker value={from} onChange={setFrom} max={to || undefined} clearable placeholder="From date" className="w-40" aria-label="From date" />
          <DatePicker value={to} onChange={setTo} min={from || undefined} clearable placeholder="To date" className="w-40" aria-label="To date" />
        </div>
      </div>

      <Card className="overflow-hidden">
        {error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <DataTable
            rows={data?.items}
            loading={loading}
            refreshing={refreshing}
            columns={columns}
            rowHref={(t) => `/transactions/${t.id}`}
            mobile={(t) => <TransactionRow tx={t} />}
            empty={<EmptyState icon={ArrowLeftRight} title="No ledger entries" description="Entries appear when collections are verified, auctions are paid, or expenses are paid." />}
          />
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={setPageSize} />}
      </Card>
    </Page>
  )
}
