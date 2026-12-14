import { useEffect, useState } from 'react'

export interface ChartColors {
  surface: string
  credit: string
  debit: string
  bar: string
  grid: string
  axis: string
}

function read(): ChartColors {
  const s = getComputedStyle(document.documentElement)
  const v = (name: string) => s.getPropertyValue(name).trim()
  return {
    surface: v('--chart-surface'),
    credit: v('--chart-credit'),
    debit: v('--chart-debit'),
    bar: v('--chart-bar'),
    grid: v('--chart-grid'),
    axis: v('--chart-axis'),
  }
}

/** Resolved chart colours (validated palette), refreshed when the theme toggles. */
export function useChartColors(): ChartColors {
  const [colors, setColors] = useState(read)
  useEffect(() => {
    const observer = new MutationObserver(() => setColors(read()))
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [])
  return colors
}

/** One blue hue, light → dark: older years lighter, the current year darkest (validated ordinal ramp). */
export const YEAR_RAMP = ['#84b9f3', '#519ced', '#2370cd', '#1757ac']
export const yearColors = (n: number) =>
  n <= 1 ? [YEAR_RAMP[3]] : Array.from({ length: n }, (_, i) => YEAR_RAMP[Math.round((i * (YEAR_RAMP.length - 1)) / (n - 1))])
