import { useMemo } from 'react'
import { dashboardService } from '@/services/dashboardService'
import { fillDailySeries } from '@/utils/calculations'
import { useFetch } from './useFetch'

export function useDashboard() {
  const query = useFetch(() => dashboardService.get(), [])
  const daily = useMemo(
    () =>
      fillDailySeries(
        (query.data?.daily ?? []).map((d) => ({ date: d.date, credits: (d.credits_paise ?? 0) / 100, debits: (d.debits_paise ?? 0) / 100 })),
        30,
        (date) => ({ date, credits: 0, debits: 0 }),
      ),
    [query.data],
  )
  return { ...query, daily }
}
