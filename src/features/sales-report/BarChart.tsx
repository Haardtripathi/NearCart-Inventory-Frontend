import { useState } from 'react'

import { cn } from '@/lib/utils'
import { niceTop, type ChartBar } from './sales-report.logic'

/** Columns with a bubble on hover, tap or the arrow keys. The page shows the same numbers as a table. */
export function BarChart({
  bars,
  label,
  formatAxis,
  describe,
  wholeNumbers = false,
}: {
  bars: ChartBar[]
  label: string
  formatAxis: (value: number) => string
  /** The bubble: the number first, then what it is. */
  describe: (bar: ChartBar) => { value: string; note: string }
  wholeNumbers?: boolean
}) {
  const [active, setActive] = useState<number | null>(null)
  const top = niceTop(Math.max(0, ...bars.map((bar) => bar.value)), wholeNumbers)
  // Room for about 6 dates on a phone.
  const labelEvery = Math.max(1, Math.ceil(bars.length / 6))
  const current = active !== null ? bars[active] : undefined

  function onKeyDown(event: React.KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key]
    if (event.key === 'Escape') setActive(null)
    if (!step) return
    event.preventDefault()
    setActive((index) => (index === null ? (step > 0 ? 0 : bars.length - 1) : Math.min(bars.length - 1, Math.max(0, index + step))))
  }

  return (
    <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-2">
      <div aria-hidden="true" className="flex h-48 flex-col justify-between text-right text-xs tabular-nums text-slate-500">
        {[top, top / 2, 0].map((tick) => <span className="-my-2" key={tick}>{formatAxis(tick)}</span>)}
      </div>
      <div
        aria-label={label}
        className="relative h-48 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-primary"
        onBlur={() => setActive(null)}
        onKeyDown={onKeyDown}
        onPointerLeave={() => setActive(null)}
        role="group"
        tabIndex={0}
      >
        <div aria-hidden="true" className="absolute inset-0 flex flex-col justify-between">
          {[0, 1, 2].map((line) => <span className="h-px bg-slate-200" key={line} />)}
        </div>
        <div aria-hidden="true" className="absolute inset-0 flex">
          {bars.map((bar, index) => (
            // The whole column answers to the pointer, also above a short bar.
            <div className="flex h-full min-w-0 flex-1 items-end justify-center px-px" key={bar.key} onPointerDown={() => setActive(index)} onPointerEnter={() => setActive(index)}>
              <div
                className={cn('w-full max-w-6 rounded-t bg-primary-hover transition-opacity', active !== null && active !== index && 'opacity-50')}
                style={{ height: `${(bar.value / top) * 100}%`, minHeight: bar.value > 0 ? 2 : 0 }}
              />
            </div>
          ))}
        </div>
        <div aria-live="polite">
          {current && active !== null ? (
            <div
              className="pointer-events-none absolute -top-3 z-10 w-36 -translate-x-1/2 -translate-y-full rounded-md bg-slate-950 px-3 py-2 text-center text-xs text-slate-200 shadow-xl"
              style={{ left: `clamp(3rem, ${((active + 0.5) / bars.length) * 100}%, calc(100% - 4.5rem))` }}
            >
              <strong className="block text-sm text-white">{describe(current).value}</strong>
              {describe(current).note}
              <span className="block">{current.title}</span>
            </div>
          ) : null}
        </div>
      </div>
      <span />
      <div aria-hidden="true" className="mt-2 flex text-xs text-slate-500">
        {bars.map((bar, index) => (
          <span className="relative h-4 min-w-0 flex-1" key={bar.key}>
            {index % labelEvery === 0 ? <span className={cn('absolute whitespace-nowrap', bars.length > 12 ? 'left-0' : 'left-1/2 -translate-x-1/2')}>{bar.label}</span> : null}
          </span>
        ))}
      </div>
    </div>
  )
}
