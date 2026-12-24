import dayjs from 'dayjs'

import type { SalesReport } from './sales-report.api'

export const PRESETS = ['today', 'days7', 'days30', 'days90', 'month'] as const
export type Preset = (typeof PRESETS)[number]

const DAY = 'YYYY-MM-DD'

/** Both days are included. */
export function presetRange(preset: Preset, today = dayjs()): { from: string; to: string } {
  const first = {
    today,
    days7: today.subtract(6, 'day'),
    days30: today.subtract(29, 'day'),
    days90: today.subtract(89, 'day'),
    month: today.startOf('month'),
  }[preset]
  return { from: first.format(DAY), to: today.format(DAY) }
}

/** Change against the days before, in whole percent. Null when nothing was sold then. */
export function percentChange(now: string | number, before: string | number): number | null {
  const previous = Number(before)
  return previous > 0 ? Math.round(((Number(now) - previous) / previous) * 100) : null
}

export interface ChartBar {
  key: string
  /** Under the bar. */
  label: string
  /** In the bubble and the table. */
  title: string
  value: number
  sales: number
}

const MAX_DAY_BARS = 45

/** One bar per day; for longer periods one per 7 days, or the bars get too thin to read. */
export function toBars(days: SalesReport['byDay']): ChartBar[] {
  const size = days.length > MAX_DAY_BARS ? 7 : 1
  const bars: ChartBar[] = []
  for (let start = 0; start < days.length; start += size) {
    const group = days.slice(start, start + size)
    const first = dayjs(group[0].date)
    const last = dayjs(group[group.length - 1].date)
    bars.push({
      key: group[0].date,
      label: first.format('D MMM'),
      title: group.length === 1 ? first.format('ddd D MMM') : `${first.format('D MMM')} – ${last.format('D MMM')}`,
      value: group.reduce((sum, day) => sum + Number(day.revenue), 0),
      sales: group.reduce((sum, day) => sum + day.sales, 0),
    })
  }
  return bars
}

const hourText = (hour: number) => dayjs().hour(hour % 24).format('h A')

/** From the first hour with an order to the last one, so the closed night takes no room. */
export function hourBars(byHour: number[]): ChartBar[] {
  const first = byHour.findIndex((sales) => sales > 0)
  if (first < 0) return []
  const last = byHour.findLastIndex((sales) => sales > 0)
  return byHour.slice(first, last + 1).map((sales, index) => {
    const hour = first + index
    return { key: String(hour), label: hourText(hour), title: `${hourText(hour)} – ${hourText(hour + 1)}`, value: sales, sales }
  })
}

/** The top of the axis: 1, 2, 2.5 or 5 times a power of ten, and never a fraction of an order. */
export function niceTop(max: number, wholeNumbers = false): number {
  if (max <= 0) return wholeNumbers ? 2 : 100
  if (wholeNumbers && max <= 2) return 2
  const power = 10 ** Math.floor(Math.log10(max))
  const steps = wholeNumbers ? [1, 2, 4, 6, 8, 10] : [1, 2, 2.5, 5, 10]
  return steps.map((step) => step * power).find((top) => top >= max) ?? 10 * power
}
