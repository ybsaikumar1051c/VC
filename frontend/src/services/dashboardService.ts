import type { Balance, DashboardData } from '@/types/transaction'
import { http } from './api'

export const dashboardService = {
  get: () => http.get<DashboardData>('/dashboard'),
  balance: () => http.get<Balance>('/transactions/balance'),
}
