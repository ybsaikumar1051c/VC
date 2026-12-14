import type { PaymentMode } from './user'
import type { FileAttachment, Transaction } from './transaction'

export type ExpenseStatus = 'pending' | 'approved' | 'rejected' | 'paid' | 'reversed'

export interface ExpenseCategory {
  id: string
  festival_id: string
  name: string
  color: string
  budget_paise: number | null
  paid_paise?: number
  committed_paise?: number
  expense_count?: number
}

export interface Approval {
  id: string
  expense_id: string
  decision: 'approved' | 'rejected'
  remarks: string | null
  decided_by: string | null
  decider?: { id: string; full_name: string } | null
  created_at: string
}

export interface Expense {
  id: string
  festival_id: string
  category_id: string
  title: string
  vendor: string | null
  description: string | null
  amount_paise: number
  expense_date: string
  status: ExpenseStatus
  payment_mode: PaymentMode | null
  payment_reference: string | null
  reference: string
  submitted_by: string | null
  approved_by: string | null
  approved_at: string | null
  paid_by: string | null
  paid_at: string | null
  rejection_reason: string | null
  created_at: string
  category?: Pick<ExpenseCategory, 'id' | 'name' | 'color'> | null
  submitter?: { id: string; full_name: string } | null
  approver?: { id: string; full_name: string } | null
  payer?: { id: string; full_name: string } | null
  approvals?: Approval[]
  attachments?: FileAttachment[]
  transactions?: Transaction[]
}

export interface ExpenseInput {
  category_id: string
  title: string
  vendor?: string | null
  description?: string | null
  amount_paise: number
  expense_date?: string | null
}

export interface CategoryInput {
  name: string
  color: string
  budget_paise?: number | null
}
