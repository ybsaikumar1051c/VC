import type { BalanceSheetData, CollectionReportData, ExpenseReportData } from '@/types/transaction'
import { http } from './api'

export interface DateRange {
  date_from?: string
  date_to?: string
}

export interface YearComparison {
  festival_id: string
  name: string
  year: number
  start_date: string
  end_date: string
  festival_date?: string | null
  is_current: boolean
  is_active?: boolean
  opening_paise: number
  collections_paise: number
  auctions_paise: number
  expenses_paise: number
  balance_paise: number
  donor_count: number
  giver_count: number
  returning_givers: number
  gift_count: number
  by_category: Record<string, number>
  winners?: { auction_id: string; item_name: string; winner_name: string; donor_id: string | null; amount_paise: number; status: string; auction_date: string }[]
  sponsor_count?: number
  sponsorship_paise?: number
  sponsors?: { sponsor_name: string; item: string; status: string; kind: string }[]
}

export const reportService = {
  summary: (params: DateRange) =>
    http.get<{ balance_sheet: BalanceSheetData; collections: CollectionReportData; expenses: ExpenseReportData }>('/reports/summary', { params }),
  collections: (params: DateRange) => http.get<CollectionReportData>('/reports/collections', { params }),
  expenses: (params: DateRange) => http.get<ExpenseReportData>('/reports/expenses', { params }),
  balanceSheet: () => http.get<BalanceSheetData>('/reports/balance-sheet'),
  /** Year-over-year totals for this festival's series, oldest first (up to 10 years). */
  comparison: () => http.get<YearComparison[]>('/reports/comparison'),
}
