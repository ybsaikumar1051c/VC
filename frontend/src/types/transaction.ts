import type { PaymentMode } from './user'

export type Direction = 'credit' | 'debit'
export type SourceType = 'collection' | 'auction' | 'expense' | 'reversal' | 'opening'

export interface Transaction {
  id: string
  festival_id: string
  direction: Direction
  amount_paise: number
  source_type: SourceType
  source_id: string | null
  reference: string
  description: string
  payment_mode: PaymentMode | null
  reversal_of: string | null
  transaction_date: string
  created_by: string | null
  created_at: string
  creator?: { id: string; full_name: string } | null
  reversed_by?: { id: string; reversal_of: string; created_at: string; description: string } | null
  original?: Transaction | null
  source?: Record<string, unknown> | null
  source_kind?: 'collection' | 'auction' | 'expense'
}

export interface Receipt {
  id: string
  festival_id: string
  receipt_no: string
  source_type: 'collection' | 'auction'
  source_id: string
  donor_name: string
  amount_paise: number
  payment_mode: PaymentMode | null
  issued_at: string
  cancelled_at: string | null
  cancel_reason: string | null
}

export interface FileAttachment {
  id: string
  festival_id: string
  entity_type: 'expense' | 'collection' | 'auction' | 'festival'
  entity_id: string
  drive_file_id: string
  file_name: string
  mime_type: string | null
  size_bytes: number | null
  web_view_link: string | null
  thumbnail_link: string | null
  uploaded_by?: string | null
  created_at: string
}

export interface Balance {
  credits_paise: number
  debits_paise: number
  balance_paise: number
  entry_count: number
}

export interface DashboardData {
  totals: {
    credits_paise: number
    debits_paise: number
    balance_paise: number
    collections_paise: number
    auctions_paise: number
    pending_collections_paise: number
    pending_collections_count: number
    pending_expenses_paise: number
    pending_expenses_count: number
    donor_count: number
    open_auctions: number
  }
  /** The cash-flow range (028): festival start → today / its end, stretched to cover every entry. */
  daily_from?: string
  daily_until?: string
  daily: { date: string; credits_paise: number | null; debits_paise: number | null }[]
  expense_by_category: { category_id: string; name: string; color: string; amount_paise: number; budget_paise: number | null }[]
  recent_transactions: Transaction[]
}

export interface CollectionReportData {
  by_status: { status: string; count: number; amount_paise: number }[]
  by_mode: { payment_mode: PaymentMode; count: number; amount_paise: number }[]
  by_area: { area: string; count: number; amount_paise: number }[]
  top_donors: { donor_id: string; full_name: string; area: string | null; count: number; amount_paise: number }[]
  auctions: { auction_id: string; item_name: string; status: string; winner: string | null; amount_paise: number | null }[]
}

export interface ExpenseReportData {
  by_category: {
    category_id: string
    name: string
    color: string
    budget_paise: number | null
    paid_paise: number
    committed_paise: number
    count: number
  }[]
  by_status: { status: string; count: number; amount_paise: number }[]
  top_vendors: { vendor: string; count: number; amount_paise: number }[]
}

export interface BalanceSheetData {
  opening_paise: number
  collections_paise: number
  auctions_paise: number
  expenses_paise: number
  credits_paise: number
  debits_paise: number
  balance_paise: number
  expense_lines: { category: string; color: string; amount_paise: number }[]
}
