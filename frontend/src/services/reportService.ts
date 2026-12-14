import type { BalanceSheetData, CollectionReportData, ExpenseReportData } from '@/types/transaction'
import { http } from './api'

export interface DateRange {
  date_from?: string
  date_to?: string
}

export const reportService = {
  summary: (params: DateRange) =>
    http.get<{ balance_sheet: BalanceSheetData; collections: CollectionReportData; expenses: ExpenseReportData }>('/reports/summary', { params }),
  collections: (params: DateRange) => http.get<CollectionReportData>('/reports/collections', { params }),
  expenses: (params: DateRange) => http.get<ExpenseReportData>('/reports/expenses', { params }),
  balanceSheet: () => http.get<BalanceSheetData>('/reports/balance-sheet'),
}
