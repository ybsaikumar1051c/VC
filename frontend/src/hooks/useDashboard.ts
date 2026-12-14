import { useMemo } from 'react'
import { dashboardService } from '@/services/dashboardService'
import { fillDailySeries, seriesEndDate } from '@/utils/calculations'
import { useAuth } from './useAuth'
import { useFetch } from './useFetch'

export function useDashboard() {
  const { festival } = useAuth()
  const query = useFetch(() => dashboardService.get(), [])
  // After the festival has ended, show its final 30 days instead of an empty "last 30 days".
  const endDate = seriesEndDate(festival?.end_date)
  const daily = useMemo(
    () =>
      fillDailySeries(
        (query.data?.daily ?? []).map((d) => ({ date: d.date, credits: (d.credits_paise ?? 0) / 100, debits: (d.debits_paise ?? 0) / 100 })),
        30,
        (date) => ({ date, credits: 0, debits: 0 }),
        endDate,
      ),
    [query.data, endDate],
  )
  return { ...query, daily, periodEnded: !!endDate }
}
