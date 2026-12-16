/** The columns each list can export to Excel (see ExportDialog). */
import { chandhaState } from '@/components/collections/ChandhaControls'
import type { ExportColumn } from '@/lib/excel'
import type { Collection, Donor } from '@/types/collection'
import type { Expense } from '@/types/expense'
import { PAYMENT_MODE_LABELS } from '@/utils/currency'

const rs = (paise: number | null | undefined) => (paise === null || paise === undefined ? null : paise / 100)

export const CHANDHA_STATUS_LABEL = { received: 'Collected', pending: 'Pending', cancelled: 'Cancelled' } as const

export const CHANDHA_EXPORT_COLUMNS: ExportColumn<Collection>[] = [
  { key: 'donor', header: 'Donor', width: 24, value: (c) => c.donor?.full_name },
  { key: 'phone', header: 'Phone', width: 14, value: (c) => c.donor?.phone },
  { key: 'area', header: 'Area', width: 18, value: (c) => c.donor?.area },
  { key: 'amount', header: 'Amount', width: 13, type: 'money', value: (c) => rs(c.amount_paise) },
  { key: 'status', header: 'Status', width: 11, value: (c) => CHANDHA_STATUS_LABEL[chandhaState(c.status)] },
  { key: 'date', header: 'Date', width: 12, type: 'date', value: (c) => c.collected_on },
  { key: 'mode', header: 'Mode', width: 12, value: (c) => PAYMENT_MODE_LABELS[c.payment_mode] },
  { key: 'reference', header: 'Reference', width: 14, default: false, value: (c) => c.reference },
  { key: 'receipt', header: 'Receipt no.', width: 14, default: false, value: (c) => c.receipt?.receipt_no },
  { key: 'payment_ref', header: 'UPI / cheque ref.', width: 16, default: false, value: (c) => c.payment_reference },
  { key: 'collector', header: 'Collected by', width: 16, default: false, value: (c) => c.collector?.full_name },
  { key: 'notes', header: 'Notes', width: 24, default: false, value: (c) => c.notes },
]

const EXPENSE_STATUS_LABEL: Record<Expense['status'], string> = {
  pending: 'Pending approval',
  approved: 'Approved',
  paid: 'Paid',
  rejected: 'Rejected',
  reversed: 'Reversed',
}

export const EXPENSE_EXPORT_COLUMNS: ExportColumn<Expense>[] = [
  { key: 'title', header: 'Expense', width: 26, value: (e) => e.title },
  { key: 'category', header: 'Category', width: 16, value: (e) => e.category?.name },
  { key: 'vendor', header: 'Vendor / paid to', width: 18, value: (e) => e.vendor },
  { key: 'amount', header: 'Amount', width: 13, type: 'money', value: (e) => rs(e.amount_paise) },
  { key: 'status', header: 'Status', width: 15, value: (e) => EXPENSE_STATUS_LABEL[e.status] },
  { key: 'date', header: 'Date', width: 12, type: 'date', value: (e) => e.expense_date },
  { key: 'mode', header: 'Payment mode', width: 13, value: (e) => (e.payment_mode ? PAYMENT_MODE_LABELS[e.payment_mode] : null) },
  { key: 'reference', header: 'Reference', width: 14, default: false, value: (e) => e.reference },
  { key: 'payment_ref', header: 'UPI / cheque ref.', width: 16, default: false, value: (e) => e.payment_reference },
  { key: 'submitter', header: 'Submitted by', width: 16, default: false, value: (e) => e.submitter?.full_name },
  { key: 'approver', header: 'Approved by', width: 16, default: false, value: (e) => e.approver?.full_name },
  { key: 'description', header: 'Description', width: 26, default: false, value: (e) => e.description },
  { key: 'reason', header: 'Rejection reason', width: 22, default: false, value: (e) => e.rejection_reason },
]

export const DONOR_EXPORT_COLUMNS: ExportColumn<Donor>[] = [
  { key: 'name', header: 'Name', width: 24, value: (d) => d.full_name },
  { key: 'phone', header: 'Phone', width: 14, value: (d) => d.phone },
  { key: 'area', header: 'Area', width: 18, value: (d) => d.area },
  { key: 'this_year', header: 'Given this year', width: 15, type: 'money', value: (d) => (d.total_paise ? rs(d.total_paise) : null) },
  { key: 'last_year', header: 'Last year', width: 13, type: 'money', value: (d) => rs(d.previous_total_paise) },
  { key: 'times', header: 'Times given', width: 11, type: 'number', default: false, value: (d) => d.collection_count ?? 0 },
  { key: 'last_on', header: 'Last given on', width: 13, type: 'date', default: false, value: (d) => d.last_collected_on },
  { key: 'email', header: 'Email', width: 24, default: false, value: (d) => d.email },
  { key: 'address', header: 'Address', width: 28, default: false, value: (d) => d.address },
  { key: 'notes', header: 'Notes', width: 24, default: false, value: (d) => d.notes },
]
