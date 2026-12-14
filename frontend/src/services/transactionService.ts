import type { Direction, SourceType, Transaction } from '@/types/transaction'
import type { Page } from '@/types/user'
import { http } from './api'

export interface TransactionFilters {
  direction?: Direction | ''
  source_type?: SourceType | ''
  search?: string
  date_from?: string
  date_to?: string
  page?: number
  page_size?: number
}

export const transactionService = {
  list: (params: TransactionFilters) => http.get<Page<Transaction>>('/transactions', { params }),
  get: (id: string) => http.get<Transaction>(`/transactions/${id}`),
  reverse: (id: string, reason: string) => http.post<Transaction>(`/transactions/${id}/reverse`, { reason }),
}
