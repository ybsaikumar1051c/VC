import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Ban, CheckCircle2, ChevronDown, Clock, Info, ListChecks, Loader2, Pencil, RotateCcw, Wallet, XCircle } from 'lucide-react'
import { toast } from 'sonner'
import { runBulk } from '@/components/common/BulkBar'
import { celebrate } from '@/components/common/Celebration'
import { ConfirmDialog } from '@/components/common/ConfirmDialog'
import { AmountInput } from '@/components/forms/AmountInput'
import { DatePicker } from '@/components/forms/DatePicker'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { Input, Textarea } from '@/components/ui/input'
import { Field } from '@/components/ui/misc'
import { Select, type SelectOption } from '@/components/ui/select'
import { useAuth } from '@/hooks/useAuth'
import { notifyDataChanged, useFetch } from '@/hooks/useFetch'
import { cn } from '@/lib/utils'
import { PaymentDialog } from '@/pages/auction/AuctionDetails'
import { errorMessage } from '@/services/api'
import { expenseService } from '@/services/expenseService'
import type { Expense, ExpenseStatus } from '@/types/expense'
import { formatINR } from '@/utils/currency'
import { todayISO } from '@/utils/date'

const META: Record<ExpenseStatus, { label: string; icon: typeof Clock; tone: string }> = {
  pending: { label: 'To approve', icon: Clock, tone: 'bg-warning/15 text-amber-700 dark:text-amber-300 border-warning/30' },
  approved: { label: 'Approved', icon: CheckCircle2, tone: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/25' },
  paid: { label: 'Paid', icon: Wallet, tone: 'bg-success/12 text-success border-success/25' },
  rejected: { label: 'Rejected', icon: XCircle, tone: 'bg-destructive/10 text-destructive border-destructive/25' },
  reversed: { label: 'Reversed', icon: RotateCcw, tone: 'bg-muted text-muted-foreground border-border' },
}

/** Who may edit this bill: approvers, or the person who submitted it. Reversed bills are final. */
export function useCanEditExpense() {
  const { can, me } = useAuth()
  return (e: Expense) => e.status !== 'reversed' && (can('expenses.approve') || (can('expenses.create') && e.submitted_by === me?.user.id))
}

/**
 * Status pill that is also the way to move a bill on. It only offers the
 * next steps that make sense (approve, reject, pay, back to pending,
 * reverse) and greys out the ones the user's role can't do.
 */
export function ExpenseStatusSelect({ e, className }: { e: Expense; className?: string }) {
  const { can, me, festival } = useAuth()
  const [busy, setBusy] = useState(false)
  const [dialog, setDialog] = useState<null | 'reject' | 'pay' | 'reverse'>(null)
  const meta = META[e.status]
  const Icon = busy ? Loader2 : meta.icon
  const own = e.submitted_by === me?.user.id
  const isAdmin = can('settings.manage')

  const approver = can('expenses.approve')
  const options: SelectOption<string>[] = [{ value: e.status, label: meta.label, icon: meta.icon }]
  if (e.status === 'pending') {
    options.push(
      { value: 'approved', label: 'Approve', icon: CheckCircle2, disabled: !approver || (own && !isAdmin), hint: !approver ? 'Needs an approver' : own && !isAdmin ? 'Someone else must approve your bill' : undefined },
      { value: 'rejected', label: 'Reject…', icon: XCircle, disabled: !approver, hint: !approver ? 'Needs an approver' : undefined },
    )
  } else if (e.status === 'approved') {
    options.push(
      { value: 'paid', label: 'Mark paid…', icon: Wallet, disabled: !can('expenses.pay'), hint: can('expenses.pay') ? undefined : 'Needs the treasurer' },
      { value: 'pending', label: 'Back to approval', icon: Clock, disabled: !approver },
      { value: 'rejected', label: 'Reject…', icon: XCircle, disabled: !approver },
    )
  } else if (e.status === 'rejected') {
    options.push({ value: 'pending', label: 'Send for approval again', icon: Clock, disabled: !(approver || (own && can('expenses.create'))) })
  } else if (e.status === 'paid') {
    options.push({ value: 'reversed', label: 'Reverse payment…', icon: Ban, disabled: !can('transactions.reverse'), hint: 'Adds a reversal entry to the ledger' })
  }

  async function run(fn: () => Promise<unknown>, done: string, party = false) {
    setBusy(true)
    try {
      await fn()
      toast.success(done)
      if (party) celebrate()
      notifyDataChanged()
    } catch (err) {
      toast.error(errorMessage(err))
      throw err
    } finally {
      setBusy(false)
    }
  }

  function change(next: string) {
    if (next === e.status) return
    if (next === 'approved') return void run(() => expenseService.decide(e.id, 'approved', 'Approved'), `${e.title}: approved`).catch(() => {})
    if (next === 'pending') return void run(() => expenseService.reopen(e.id), `${e.title}: back to approval`).catch(() => {})
    if (next === 'rejected') return setDialog('reject')
    if (next === 'paid') return setDialog('pay')
    if (next === 'reversed') return setDialog('reverse')
  }

  return (
    <div className={cn('inline-block', className)} onClick={(ev) => ev.stopPropagation()}>
      <Select
        value={e.status}
        onValueChange={change}
        disabled={busy || options.length === 1}
        aria-label={`Status of ${e.title}`}
        options={options}
        contentClassName="min-w-[13rem]"
        triggerClassName={cn(
          'group inline-flex h-8 items-center gap-1.5 rounded-full border pl-2.5 pr-2 font-sans text-xs font-semibold tracking-normal transition-[box-shadow,filter] hover:brightness-95 dark:hover:brightness-110',
          'focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 data-[state=open]:ring-4 data-[state=open]:ring-primary/15 disabled:cursor-default disabled:hover:brightness-100',
          meta.tone,
        )}
        renderValue={() => (
          <>
            <Icon className={cn('h-3.5 w-3.5 shrink-0', busy && 'animate-spin')} aria-hidden />
            <span>{meta.label}</span>
            {options.length > 1 && <ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60 transition-transform group-data-[state=open]:rotate-180" aria-hidden />}
          </>
        )}
      />
      <ConfirmDialog
        open={dialog === 'reject'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Reject this bill?"
        description={`${formatINR(e.amount_paise)} for “${e.title}”. Nothing is paid. The person who submitted it can fix it and send it again.`}
        confirmLabel="Reject"
        variant="destructive"
        reasonLabel="Reason"
        reasonPlaceholder="e.g. Bill photo missing, amount does not match"
        onConfirm={(reason) =>
          run(async () => {
            if (e.status === 'approved') await expenseService.reopen(e.id)
            await expenseService.decide(e.id, 'rejected', reason)
          }, `${e.title}: rejected`)
        }
      />
      <ConfirmDialog
        open={dialog === 'reverse'}
        onOpenChange={(o) => !o && setDialog(null)}
        title="Reverse this payment?"
        description={`${formatINR(e.amount_paise)} goes back into the balance. The ledger keeps the payment and adds a reversal entry; the bill is marked Reversed.`}
        confirmLabel="Reverse payment"
        variant="destructive"
        reasonLabel="Reason"
        reasonPlaceholder="e.g. Paid twice, vendor refunded"
        onConfirm={(reason) => run(() => expenseService.reverse(e.id, reason), `${e.title}: payment reversed`)}
      />
      <PaymentDialog
        open={dialog === 'pay'}
        onOpenChange={(o) => !o && setDialog(null)}
        amount={e.amount_paise}
        name={e.vendor ?? e.title}
        title="Record bill payment"
        confirmLabel="Mark as paid"
        paidOn={{ defaultDate: defaultPaidOn(e.expense_date, festival?.end_date) }}
        onPay={async (mode, ref, date) => {
          await expenseService.pay(e.id, mode, ref, date)
          toast.success(`${e.title}: paid`, { description: 'Debit posted to the ledger.' })
          notifyDataChanged()
        }}
      />
    </div>
  )
}

/** Default "paid on" day: today, or the bill's own date once the festival is over (bills entered late). */
export function defaultPaidOn(expenseDate: string | null | undefined, festivalEnd: string | null | undefined): string {
  const today = todayISO()
  if (festivalEnd && festivalEnd < today && expenseDate) return expenseDate.slice(0, 10) < today ? expenseDate.slice(0, 10) : today
  return today
}

/** A bill's own date as its paid-on day (never in the future). */
function ownPaidOn(e: Expense): string {
  const today = todayISO()
  const d = e.expense_date?.slice(0, 10)
  return d && d < today ? d : today
}

const schema = z.object({
  category_id: z.string().min(1, 'Choose a category'),
  title: z.string().trim().min(2, 'What was this for?').max(160),
  vendor: z.string().trim().max(120),
  amount_paise: z.number({ invalid_type_error: 'Enter the amount' }).int().positive('Amount must be more than zero').max(100_000_000_000),
  expense_date: z.string().min(1, 'Pick the bill date').refine((d) => d <= todayISO(), 'Date cannot be in the future'),
  description: z.string().trim().max(1000),
})
type Values = z.infer<typeof schema>

/** Edit a bill's details. Explains up front what saving does to its status. */
export function ExpenseEditDialog({ e, open, onOpenChange }: { e: Expense; open: boolean; onOpenChange: (o: boolean) => void }) {
  const { data: categories } = useFetch(() => (open ? expenseService.categories() : Promise.resolve(null)), [open])
  const form = useForm<Values>({ resolver: zodResolver(schema) })
  const errors = form.formState.errors

  useEffect(() => {
    if (open)
      form.reset({
        category_id: e.category_id,
        title: e.title,
        vendor: e.vendor ?? '',
        amount_paise: e.amount_paise,
        expense_date: e.expense_date,
        description: e.description ?? '',
      })
  }, [open, e, form])

  const paid = e.status === 'paid'
  const amountOrCategoryChanged = form.watch('amount_paise') !== e.amount_paise || form.watch('category_id') !== e.category_id
  const note =
    e.status === 'rejected'
      ? 'Saving sends this bill for approval again.'
      : e.status === 'approved' && amountOrCategoryChanged
        ? 'A new amount or category needs approval again, so this bill goes back to “To approve”.'
        : paid
          ? 'This bill is paid, so its amount is locked. To change it, reverse the payment from the status menu.'
          : null

  const onSubmit = form.handleSubmit(async (v) => {
    const changes: Record<string, unknown> = {}
    if (v.title !== e.title) changes.title = v.title
    if ((v.vendor || null) !== (e.vendor || null)) changes.vendor = v.vendor
    if ((v.description || null) !== (e.description || null)) changes.description = v.description
    if (v.category_id !== e.category_id) changes.category_id = v.category_id
    if (v.expense_date !== e.expense_date) changes.expense_date = v.expense_date
    if (!paid && v.amount_paise !== e.amount_paise) changes.amount_paise = v.amount_paise
    if (!Object.keys(changes).length) return onOpenChange(false)
    try {
      const updated = await expenseService.update(e.id, changes)
      toast.success('Bill updated', { description: updated.status !== e.status ? 'Sent for approval again.' : undefined })
      notifyDataChanged()
      onOpenChange(false)
    } catch (err) {
      toast.error(errorMessage(err))
    }
  })

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => !form.formState.isSubmitting && onOpenChange(o)}
      title="Edit bill"
      description={e.reference}
      footer={
        <>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={form.formState.isSubmitting}>
            Cancel
          </Button>
          <Button onClick={onSubmit} loading={form.formState.isSubmitting}>
            Save changes
          </Button>
        </>
      }
    >
      <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
        {note && (
          <p className="flex items-start gap-2 rounded-xl bg-blue-500/10 p-3 text-sm text-blue-800 dark:text-blue-200 sm:col-span-2">
            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> {note}
          </p>
        )}
        <Field label="Title" htmlFor="ex-title" required error={errors.title?.message} className="sm:col-span-2">
          <Input id="ex-title" {...form.register('title')} aria-invalid={!!errors.title} />
        </Field>
        <Field label="Category" htmlFor="ex-cat" required error={errors.category_id?.message}>
          <Controller
            control={form.control}
            name="category_id"
            render={({ field }) => (
              <Select
                id="ex-cat"
                value={field.value}
                onValueChange={field.onChange}
                onBlur={field.onBlur}
                invalid={!!errors.category_id}
                options={(categories ?? (e.category ? [e.category] : [])).map((c) => ({
                  value: c.id,
                  label: (
                    <span className="flex items-center gap-2">
                      <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.color }} />
                      {c.name}
                    </span>
                  ),
                }))}
              />
            )}
          />
        </Field>
        <Field label="Vendor / shop" htmlFor="ex-vendor" error={errors.vendor?.message}>
          <Input id="ex-vendor" {...form.register('vendor')} />
        </Field>
        <Field label="Amount" htmlFor="ex-amount" required error={errors.amount_paise?.message} hint={paid ? 'Locked: already paid' : undefined}>
          {paid ? (
            <Input id="ex-amount" value={formatINR(e.amount_paise)} disabled readOnly />
          ) : (
            <Controller
              control={form.control}
              name="amount_paise"
              render={({ field }) => <AmountInput id="ex-amount" value={field.value} onChange={(v) => field.onChange(v ?? undefined)} onBlur={field.onBlur} invalid={!!errors.amount_paise} showWords={false} />}
            />
          )}
        </Field>
        <Field label="Bill date" htmlFor="ex-date" required error={errors.expense_date?.message}>
          <Controller
            control={form.control}
            name="expense_date"
            render={({ field }) => <DatePicker id="ex-date" value={field.value} onChange={field.onChange} onBlur={field.onBlur} max={todayISO()} invalid={!!errors.expense_date} />}
          />
        </Field>
        <Field label="Details" htmlFor="ex-desc" error={errors.description?.message} className="sm:col-span-2">
          <Textarea id="ex-desc" {...form.register('description')} />
        </Field>
      </form>
    </Dialog>
  )
}

/** Pencil button that opens the edit dialog; renders nothing when the user can't edit. */
export function ExpenseEditButton({ e, label }: { e: Expense; label?: boolean }) {
  const canEdit = useCanEditExpense()
  const [open, setOpen] = useState(false)
  if (!canEdit(e)) return null
  return (
    <span onClick={(ev) => ev.stopPropagation()}>
      {label ? (
        <Button variant="outline" onClick={() => setOpen(true)}>
          <Pencil /> Edit
        </Button>
      ) : (
        <Button size="icon-sm" variant="ghost" onClick={() => setOpen(true)} aria-label={`Edit ${e.title}`} title="Edit bill">
          <Pencil />
        </Button>
      )}
      <ExpenseEditDialog e={e} open={open} onOpenChange={setOpen} />
    </span>
  )
}

type BulkExpenseAction = 'approve' | 'reject' | 'pending' | 'pay' | 'reverse'

/** Bulk status change for the selected bills. Each action only touches bills it applies to. */
export function ExpenseBulkActions({ rows, onDone }: { rows: Expense[]; onDone: () => void }) {
  const { can, festival } = useAuth()
  const [action, setAction] = useState<BulkExpenseAction | null>(null)
  const [progress, setProgress] = useState(0)
  const approver = can('expenses.approve')
  const ACTIONS: { value: BulkExpenseAction; label: string; icon: typeof Clock; from: ExpenseStatus[]; allowed: boolean }[] = [
    { value: 'approve', label: 'Approve', icon: CheckCircle2, from: ['pending'], allowed: approver },
    { value: 'pay', label: 'Mark paid', icon: Wallet, from: ['approved'], allowed: can('expenses.pay') },
    { value: 'pending', label: 'Back to approval', icon: Clock, from: ['approved', 'rejected'], allowed: approver },
    { value: 'reject', label: 'Reject', icon: XCircle, from: ['pending', 'approved'], allowed: approver },
    { value: 'reverse', label: 'Reverse payment', icon: Ban, from: ['paid'], allowed: can('transactions.reverse') },
  ]
  const current = ACTIONS.find((a) => a.value === action)
  const eligible = current ? rows.filter((r) => current.from.includes(r.status)) : []
  const total = eligible.reduce((s, r) => s + r.amount_paise, 0)
  const skipped = rows.length - eligible.length
  const note = `${skipped ? ` ${skipped} other selected bill${skipped === 1 ? '' : 's'} will be left as they are.` : ''}${progress ? ` Done ${progress} of ${eligible.length}…` : ''}`

  async function run(apply: (e: Expense) => Promise<unknown>, verb: string) {
    await runBulk(eligible, apply, (n) => `${n} bill${n === 1 ? '' : 's'} ${verb}`, setProgress)
    setAction(null)
    onDone()
  }

  const options = ACTIONS.filter((a) => a.allowed).map((a) => {
    const n = rows.filter((r) => a.from.includes(r.status)).length
    return { value: a.value, label: `${a.label} (${n})`, icon: a.icon, disabled: n === 0 }
  })
  if (!options.length) return null

  return (
    <>
      <Select
        value=""
        onValueChange={(v) => {
          setProgress(0)
          setAction(v as BulkExpenseAction)
        }}
        placeholder="Change status…"
        renderValue={() => <span className="flex items-center gap-2"><ListChecks className="h-4 w-4 text-primary" />{`Change status (${rows.length})`}</span>}
        aria-label="Change status of selected bills"
        align="end"
        options={options}
        disabled={rows.length === 0}
        className="h-9 w-full border-primary/40 font-medium data-[placeholder]:text-foreground sm:w-52"
      />
      <ConfirmDialog
        open={action === 'approve' || action === 'pending'}
        onOpenChange={(o) => !o && setAction(null)}
        title={action === 'approve' ? `Approve ${eligible.length} bill${eligible.length === 1 ? '' : 's'}?` : `Send ${eligible.length} bill${eligible.length === 1 ? '' : 's'} back to approval?`}
        description={`${formatINR(total)} in total.${action === 'approve' ? ' Bills you submitted yourself need someone else to approve them, unless you are an admin.' : ''}${note}`}
        confirmLabel={action === 'approve' ? 'Approve' : 'Back to approval'}
        onConfirm={() =>
          action === 'approve'
            ? run((e) => expenseService.decide(e.id, 'approved', 'Approved'), 'approved')
            : run((e) => expenseService.reopen(e.id), 'sent back to approval')
        }
      />
      <ConfirmDialog
        open={action === 'reject' || action === 'reverse'}
        onOpenChange={(o) => !o && setAction(null)}
        title={action === 'reject' ? `Reject ${eligible.length} bill${eligible.length === 1 ? '' : 's'}?` : `Reverse ${eligible.length} payment${eligible.length === 1 ? '' : 's'}?`}
        description={
          action === 'reject'
            ? `${formatINR(total)} in total. Nothing is paid; whoever submitted each bill can fix it and send it again.${note}`
            : `${formatINR(total)} goes back into the balance. The ledger keeps each payment and adds a reversal entry.${note}`
        }
        confirmLabel={action === 'reject' ? 'Reject' : 'Reverse payments'}
        variant="destructive"
        reasonLabel="Reason"
        reasonPlaceholder={action === 'reject' ? 'e.g. Bill photos missing' : 'e.g. Paid twice, vendor refunded'}
        onConfirm={(reason) =>
          action === 'reject'
            ? run(async (e) => {
                if (e.status === 'approved') await expenseService.reopen(e.id)
                await expenseService.decide(e.id, 'rejected', reason)
              }, 'rejected')
            : run((e) => expenseService.reverse(e.id, reason), 'reversed')
        }
      />
      <PaymentDialog
        open={action === 'pay'}
        onOpenChange={(o) => !o && setAction(null)}
        amount={total}
        name={`${eligible.length} approved bill${eligible.length === 1 ? '' : 's'}`}
        title="Record bill payments"
        confirmLabel={`Mark ${eligible.length} paid`}
        paidOn={{ defaultDate: defaultPaidOn(null, null), ownDate: true, ownDateDefault: !!festival?.end_date && festival.end_date < todayISO() }}
        onPay={(mode, ref, date) => run((e) => expenseService.pay(e.id, mode, ref, date === null ? ownPaidOn(e) : date), 'paid')}
      />
    </>
  )
}
