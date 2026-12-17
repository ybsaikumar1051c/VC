import { useState } from 'react'
import { motion } from 'framer-motion'
import { Check, Wallet, X } from 'lucide-react'
import { useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { ErrorState } from '@/components/common/EmptyState'
import { Loader } from '@/components/common/Loader'
import { Page } from '@/components/common/Motion'
import { DetailRow, PageHeader } from '@/components/common/PageHeader'
import { defaultPaidOn, ExpenseEditButton, ExpenseStatusSelect } from '@/components/expenses/ExpenseControls'
import { Timeline } from '@/components/common/Timeline'
import { TransactionRow } from '@/components/dashboard/RecentTransactions'
import { AttachmentGrid, FileUpload } from '@/components/forms/FileUpload'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { errorMessage } from '@/services/api'
import { expenseService } from '@/services/expenseService'
import { uploadService } from '@/services/uploadService'
import { amountInWords, formatINR, PAYMENT_MODE_LABELS } from '@/utils/currency'
import { formatDate, formatDateTime } from '@/utils/date'
import { PaymentDialog } from '../auction/AuctionDetails'
import { CategoryChip } from './Expenses'

export default function ExpenseDetails() {
  const { id = '' } = useParams()
  const { can, me, festival } = useAuth()
  const { data: e, loading, error, reload } = useFetch(() => expenseService.get(id), [id], { cacheKey: 'expense' })
  const [rejectOpen, setRejectOpen] = useState(false)
  const [approveOpen, setApproveOpen] = useState(false)
  const [payOpen, setPayOpen] = useState(false)

  if (loading && !e) return <Loader />
  if (error || !e) return <ErrorState message={error ?? 'Not found'} onRetry={reload} />

  const ownSubmission = e.submitted_by === me?.user.id
  const rejected = e.approvals?.find((a) => a.decision === 'rejected')

  return (
    <Page>
      <PageHeader
        backTo="/expenses"
        eyebrow={e.reference}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {e.title} <ExpenseStatusSelect e={e} />
          </span>
        }
        description={
          <span className="flex flex-wrap items-center gap-2">
            <CategoryChip name={e.category?.name} color={e.category?.color} /> · {formatDate(e.expense_date)}
            {e.vendor && <> · {e.vendor}</>}
          </span>
        }
        actions={
          <>
            <ExpenseEditButton e={e} label />
            {e.status === 'pending' && can('expenses.approve') && (
              <>
                <Button variant="outline" onClick={() => setRejectOpen(true)}>
                  <X /> Reject
                </Button>
                <Button onClick={() => setApproveOpen(true)} title={ownSubmission ? 'Non-admins cannot approve their own expense' : undefined}>
                  <Check /> Approve
                </Button>
              </>
            )}
            {e.status === 'approved' && can('expenses.pay') && (
              <Button variant="success" onClick={() => setPayOpen(true)}>
                <Wallet /> Record payment
              </Button>
            )}
          </>
        }
      />

      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-wrap items-end justify-between gap-4 rounded-3xl border bg-card p-6 shadow-soft"
        style={{ backgroundImage: `linear-gradient(135deg, ${e.category?.color ?? '#f97316'}14, transparent 60%)` }}
      >
        <div>
          <p className="text-sm text-muted-foreground">Amount</p>
          <p className="text-4xl font-bold tabular">{formatINR(e.amount_paise)}</p>
          <p className="mt-1 text-xs italic text-muted-foreground">{amountInWords(e.amount_paise)}</p>
        </div>
        {e.status === 'paid' && (
          <p className="text-sm text-muted-foreground">
            Paid via <span className="font-semibold text-foreground">{PAYMENT_MODE_LABELS[e.payment_mode ?? '']}</span>
            {e.payment_reference && <> · {e.payment_reference}</>}
          </p>
        )}
      </motion.div>

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card>
            <CardHeader>
              <CardTitle>Bills & photos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <AttachmentGrid items={e.attachments ?? []} />
              <FileUpload
                compact
                onUpload={async (file, onProgress) => {
                  const att = await uploadService.upload(file, 'expense', e.id, onProgress)
                  notifyDataChanged()
                  return att
                }}
              />
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>Details</CardTitle>
            </CardHeader>
            <CardContent>
              <dl className="divide-y">
                <DetailRow label="Submitted by">{e.submitter?.full_name ?? '—'}</DetailRow>
                <DetailRow label="Vendor">{e.vendor ?? '—'}</DetailRow>
                <DetailRow label="Bill date">{formatDate(e.expense_date)}</DetailRow>
                {e.description && <DetailRow label="Details">{e.description}</DetailRow>}
              </dl>
            </CardContent>
          </Card>
          {!!e.transactions?.length && (
            <Card>
              <CardHeader>
                <CardTitle>Ledger entries</CardTitle>
              </CardHeader>
              <CardContent className="-mx-2">
                {e.transactions.map((t) => (
                  <TransactionRow key={t.id} tx={t} />
                ))}
              </CardContent>
            </Card>
          )}
        </div>
        <Card className="self-start">
          <CardHeader>
            <CardTitle>Approval trail</CardTitle>
          </CardHeader>
          <CardContent>
            <Timeline
              steps={[
                { label: 'Submitted', by: e.submitter?.full_name, at: formatDateTime(e.created_at), done: true },
                rejected
                  ? { label: 'Rejected', by: rejected.decider?.full_name, at: formatDateTime(rejected.created_at), done: true, tone: 'bad', note: rejected.remarks }
                  : { label: 'Approved', by: e.approver?.full_name, at: e.approved_at ? formatDateTime(e.approved_at) : undefined, done: !!e.approved_at, note: e.approvals?.find((a) => a.decision === 'approved')?.remarks },
                ...(!rejected ? [{ label: 'Paid — debit posted', by: e.payer?.full_name, at: e.paid_at ? formatDateTime(e.paid_at) : undefined, done: !!e.paid_at }] : []),
                ...(e.status === 'reversed' ? [{ label: 'Payment reversed', done: true, tone: 'bad' as const }] : []),
              ]}
            />
          </CardContent>
        </Card>
      </div>

      <ConfirmDialog
        open={approveOpen}
        onOpenChange={setApproveOpen}
        title="Approve this expense?"
        description={`${formatINR(e.amount_paise)} for “${e.title}”. The treasurer can then record payment.`}
        confirmLabel="Approve"
        onConfirm={async () => {
          try {
            await expenseService.decide(e.id, 'approved', 'Approved')
            toast.success('Expense approved')
            notifyDataChanged()
          } catch (err) {
            toast.error(errorMessage(err))
            throw err
          }
        }}
      >
        {ownSubmission && !can('settings.manage') && (
          <p className="rounded-xl bg-warning/15 p-3 text-sm">You submitted this expense. Another approver must approve it.</p>
        )}
      </ConfirmDialog>
      <ConfirmDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        title="Reject this expense?"
        confirmLabel="Reject"
        variant="destructive"
        reasonLabel="Reason for rejection"
        onConfirm={async (reason) => {
          try {
            await expenseService.decide(e.id, 'rejected', reason)
            toast.success('Expense rejected')
            notifyDataChanged()
          } catch (err) {
            toast.error(errorMessage(err))
            throw err
          }
        }}
      />
      <PaymentDialog
        open={payOpen}
        onOpenChange={setPayOpen}
        amount={e.amount_paise}
        name={e.vendor ?? e.title}
        title="Record expense payment"
        confirmLabel="Mark as paid"
        paidOn={{ defaultDate: defaultPaidOn(e.expense_date, festival?.end_date) }}
        onPay={async (mode, ref, date) => {
          await expenseService.pay(e.id, mode, ref, date)
          toast.success('Payment recorded — debit posted to the ledger')
          notifyDataChanged()
        }}
      />
    </Page>
  )
}
