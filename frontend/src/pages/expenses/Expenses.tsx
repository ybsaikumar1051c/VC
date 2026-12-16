import { useEffect, useState } from 'react'
import { Download, Plus, ReceiptIndianRupee, Tags } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import { toast } from 'sonner'
import { BulkBar } from '@/components/common/BulkBar'
import { DataTable, type Column } from '@/components/common/DataTable'
import { EmptyState, ErrorState } from '@/components/common/EmptyState'
import { Page } from '@/components/common/Motion'
import { PageHeader } from '@/components/common/PageHeader'
import { Pagination } from '@/components/common/Pagination'
import { SearchBar } from '@/components/common/SearchBar'
import { ExpenseBulkActions, ExpenseEditButton, ExpenseStatusSelect } from '@/components/expenses/ExpenseControls'
import { StatusBadge } from '@/components/common/StatusBadge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Select } from '@/components/ui/select'
import { Tabs } from '@/components/ui/misc'
import { useFetch } from '@/hooks/useFetch'
import { fetchAllPages, useDebounced, usePagination } from '@/hooks/usePagination'
import { usePermissions } from '@/hooks/usePermissions'
import { downloadCSV, rupees } from '@/lib/csv'
import { errorMessage } from '@/services/api'
import { expenseService } from '@/services/expenseService'
import type { Expense, ExpenseStatus } from '@/types/expense'
import { formatINR } from '@/utils/currency'
import { formatDate } from '@/utils/date'

export function CategoryChip({ name, color }: { name?: string; color?: string }) {
  if (!name) return null
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
      <span className="h-2 w-2 rounded-full" style={{ background: color }} />
      {name}
    </span>
  )
}

export default function Expenses() {
  const [params, setParams] = useSearchParams()
  const status = (params.get('status') ?? '') as ExpenseStatus | ''
  const [category, setCategory] = useState(params.get('category') ?? '')
  const [search, setSearch] = useState('')
  const q = useDebounced(search)
  const { page, setPage, pageSize, setPageSize } = usePagination(`${status}|${category}|${q}`, 'expenses')
  const { can } = usePermissions()

  const categories = useFetch(() => expenseService.categories(), [])
  const { data, loading, error, refreshing, reload } = useFetch(
    () => expenseService.list({ status, category_id: category, search: q, page, page_size: pageSize }),
    [status, category, q, page, pageSize],
  )
  // Bulk selection: kept across pages, cleared when the filters change.
  const canBulk = can('expenses.approve') || can('expenses.pay') || can('transactions.reverse')
  const [selected, setSelected] = useState<Map<string, Expense>>(new Map())
  useEffect(() => setSelected(new Map()), [status, category, q])
  async function selectAllMatching() {
    const all = await fetchAllPages((p, size) => expenseService.list({ status, category_id: category, search: q, page: p, page_size: size }))
    setSelected(new Map(all.map((e) => [e.id, e])))
  }

  async function exportCsv() {
    try {
      const all = { items: await fetchAllPages((p, size) => expenseService.list({ status, category_id: category, search: q, page: p, page_size: size })) }
      downloadCSV(
        `expenses-${status || 'all'}.csv`,
        ['Date', 'Reference', 'Title', 'Vendor', 'Category', 'Amount (Rs)', 'Status', 'Submitted by', 'Approved by', 'Payment mode'],
        all.items.map((e) => [e.expense_date, e.reference, e.title, e.vendor, e.category?.name, rupees(e.amount_paise), e.status, e.submitter?.full_name, e.approver?.full_name, e.payment_mode]),
      )
    } catch (e) {
      toast.error(errorMessage(e))
    }
  }

  const columns: Column<Expense>[] = [
    {
      key: 'title',
      header: 'Expense',
      cell: (e) => (
        <div className="min-w-0">
          <p className="truncate font-medium">{e.title}</p>
          <p className="truncate text-xs text-muted-foreground">{e.vendor ?? e.reference}</p>
        </div>
      ),
    },
    { key: 'category', header: 'Category', cell: (e) => <CategoryChip name={e.category?.name} color={e.category?.color} /> },
    { key: 'date', header: 'Date', cell: (e) => <span className="text-muted-foreground">{formatDate(e.expense_date)}</span> },
    { key: 'by', header: 'Submitted by', cell: (e) => <span className="text-muted-foreground">{e.submitter?.full_name ?? '—'}</span> },
    { key: 'status', header: 'Status', cell: (e) => <ExpenseStatusSelect e={e} /> },
    { key: 'amount', header: 'Amount', align: 'right', cell: (e) => <span className="font-semibold tabular">{formatINR(e.amount_paise)}</span> },
    { key: 'edit', header: '', align: 'right', cell: (e) => <ExpenseEditButton e={e} /> },
  ]

  return (
    <Page>
      <PageHeader
        title="Expenses"
        description="Bills are approved, then paid. Change a status from the list or use the pencil to edit a bill. Only a paid bill reduces the balance."
        actions={
          <>
            <Button asChild variant="outline">
              <Link to="/expenses/categories">
                <Tags /> Categories
              </Link>
            </Button>
            <Button variant="outline" onClick={exportCsv}>
              <Download /> Export
            </Button>
            {can('expenses.create') && (
              <Button asChild>
                <Link to="/expenses/new">
                  <Plus /> Add expense
                </Link>
              </Button>
            )}
          </>
        }
      />
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <Tabs
          id="expense-status"
          value={status}
          onChange={(v) => setParams(v ? { status: v } : {})}
          options={[
            { value: '', label: 'All' },
            { value: 'pending', label: 'To approve' },
            { value: 'approved', label: 'To pay' },
            { value: 'paid', label: 'Paid' },
            { value: 'rejected', label: 'Rejected' },
          ]}
        />
        <div className="flex gap-2">
          <SearchBar value={search} onChange={setSearch} placeholder="Search title, vendor, EX-…" />
          <Select
            value={category}
            onValueChange={setCategory}
            className="w-44"
            aria-label="Category"
            align="end"
            options={[{ value: '', label: 'All categories' }, ...(categories.data ?? []).map((c) => ({ value: c.id, label: c.name }))]}
          />
        </div>
      </div>
      <Card className="overflow-hidden">
        {canBulk && (
          <BulkBar selected={selected} onChange={setSelected} pageRows={data?.items ?? []} pageBusy={loading || refreshing} totalMatching={data?.total ?? 0} onSelectAllMatching={selectAllMatching}>
            <ExpenseBulkActions rows={[...selected.values()]} onDone={() => setSelected(new Map())} />
          </BulkBar>
        )}
        {error && !data ? (
          <ErrorState message={error} onRetry={reload} />
        ) : (
          <DataTable
            rows={data?.items}
            loading={loading}
            refreshing={refreshing}
            columns={columns}
            rowHref={(e) => `/expenses/${e.id}`}
            selection={canBulk ? { selected, onChange: setSelected } : undefined}
            mobile={(e) => (
              <div className="flex items-center gap-3">
                <span className="h-9 w-1.5 shrink-0 rounded-full" style={{ background: e.category?.color }} />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{e.title}</p>
                  <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                    <StatusBadge status={e.status} /> {formatDate(e.expense_date)}
                  </div>
                </div>
                <p className="font-semibold tabular">{formatINR(e.amount_paise)}</p>
              </div>
            )}
            empty={
              <EmptyState
                icon={ReceiptIndianRupee}
                title={q || status || category ? 'No matching expenses' : 'No expenses yet'}
                description="Submit bills here so the committee can approve and pay them."
                action={
                  can('expenses.create') && (
                    <Button asChild>
                      <Link to="/expenses/new">
                        <Plus /> Add expense
                      </Link>
                    </Button>
                  )
                }
              />
            }
          />
        )}
        {data && <Pagination page={page} pageSize={pageSize} total={data.total} onPageChange={setPage} onPageSizeChange={setPageSize} />}
      </Card>
    </Page>
  )
}
