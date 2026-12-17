import { useMemo } from 'react'
import { dashboardService } from '@/services/dashboardService'
import { cashFlowSeries, fillDailySeries, seriesEndDate } from '@/utils/calculations'
import { useAuth } from './useAuth'
import { useFetch } from './useFetch'

export function useDashboard() {
  const { festival } = useAuth()
  const query = useFetch(() => dashboardService.get(), [], { cacheKey: 'dashboard' })
  // After the festival has ended, show its final 30 days instead of an empty "last 30 days".
  const endDate = seriesEndDate(festival?.end_date)
  const flow = useMemo(() => {
    const rows = (query.data?.daily ?? []).map((d) => ({ date: d.date, credits: (d.credits_paise ?? 0) / 100, debits: (d.debits_paise ?? 0) / 100 }))
    const from = query.data?.daily_from
    const until = query.data?.daily_until
    // The whole festival (028); older servers send only the last 30 days.
    if (from && until) return { ...cashFlowSeries(rows, from, until), from, until }
    return { points: fillDailySeries(rows, 30, (date) => ({ date, credits: 0, debits: 0 }), endDate), weekly: false, from: null, until: null }
  }, [query.data, endDate])
  return { ...query, daily: flow.points, weekly: flow.weekly, flowFrom: flow.from, flowUntil: flow.until, periodEnded: !!endDate }
}
