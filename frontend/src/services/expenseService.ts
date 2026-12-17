import type { CategoryInput, Expense, ExpenseCategory, ExpenseInput, ExpenseStatus } from '@/types/expense'
import type { Page, PaymentMode } from '@/types/user'
import type { BulkResult } from '@/components/common/BulkBar'
import { http, withIdempotency } from './api'

export const expenseService = {
  list: (params: { status?: ExpenseStatus | ''; category_id?: string; search?: string; page?: number; page_size?: number }) =>
    http.get<Page<Expense>>('/expenses', { params }),
  get: (id: string) => http.get<Expense>(`/expenses/${id}`),
  create: (body: ExpenseInput, key: string) => http.post<Expense>('/expenses', body, withIdempotency(key)),
  decide: (id: string, decision: 'approved' | 'rejected', remarks?: string) =>
    http.post<Expense>(`/expenses/${id}/decision`, { decision, remarks: remarks || null }),
  /** paid_on: the day the money left (ledger date); today when left out. */
  pay: (id: string, payment_mode: PaymentMode, payment_reference?: string, paid_on?: string | null) =>
    http.post<Expense>(`/expenses/${id}/pay`, { payment_mode, payment_reference: payment_reference || null, ...(paid_on ? { paid_on } : {}) }),
  /** Only the fields sent change; see migration 016 for what that does to the status. */
  update: (id: string, body: Partial<ExpenseInput>) => http.patch<Expense>(`/expenses/${id}`, body),
  reopen: (id: string, reason?: string) => http.post<Expense>(`/expenses/${id}/reopen`, { reason: reason || null }),
  reverse: (id: string, reason: string) => http.post<Expense>(`/expenses/${id}/reverse`, { reason }),
  /** One status change for many bills in one request (at most 200). */
  bulk: (body: {
    ids: string[]
    action: 'approve' | 'reject' | 'pending' | 'pay' | 'reverse'
    reason?: string
    payment_mode?: PaymentMode
    payment_reference?: string | null
    paid_on?: string | null
    own_date?: boolean
  }) => http.post<BulkResult>('/expenses/bulk', body),
  categories: () => http.get<ExpenseCategory[]>('/expenses/categories'),
  createCategory: (body: CategoryInput) => http.post<ExpenseCategory>('/expenses/categories', body),
  updateCategory: (id: string, body: Partial<CategoryInput>) => http.patch<ExpenseCategory>(`/expenses/categories/${id}`, body),
}
