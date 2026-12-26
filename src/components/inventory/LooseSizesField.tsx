import { LOOSE_SIZES, looseSizeName, looseSizePrice, type LooseState, type LooseUnit } from '@/lib/looseSizes'
import { cn } from '@/lib/utils'

const HOW: Array<{ label: string; unit: LooseUnit | null }> = [
  { label: 'By piece or pack', unit: null },
  { label: 'Loose, by weight', unit: 'KG' },
  { label: 'Loose, by litre', unit: 'L' },
]

const chip = (on: boolean) =>
  cn(
    'min-h-11 rounded-xl border px-3 py-1.5 text-sm font-semibold transition',
    on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400',
  )

/** Tomatoes, dal, oil from the drum: one price for 1 kg, and the sizes customers can choose. */
export function LooseSizesField({ value, fullPrice, onChange }: { value: LooseState; fullPrice: number; onChange: (next: LooseState) => void }) {
  const { unit, sizes } = value
  const all = [...new Set([...LOOSE_SIZES, ...sizes])].sort((a, b) => a - b)
  return (
    <div className="space-y-3 rounded-md border border-slate-200 bg-slate-50/80 p-4">
      <p className="text-sm font-semibold text-slate-900">How do you sell it?</p>
      <div className="flex flex-wrap gap-2">
        {HOW.map((way) => (
          <button
            key={way.label}
            type="button"
            aria-pressed={unit === way.unit}
            className={chip(unit === way.unit)}
            onClick={() => onChange({ unit: way.unit, sizes: way.unit ? (sizes.length > 0 ? sizes : [0.25, 0.5, 2]) : [] })}
          >
            {way.label}
          </button>
        ))}
      </div>
      {unit ? (
        <>
          <p className="text-sm font-semibold text-slate-900">Sizes customers can choose</p>
          <div className="flex flex-wrap gap-2">
            {all.map((size) => {
              const on = sizes.includes(size)
              return (
                <button
                  key={size}
                  type="button"
                  aria-pressed={on}
                  className={chip(on)}
                  onClick={() => onChange({ unit, sizes: on ? sizes.filter((other) => other !== size) : [...sizes, size].sort((a, b) => a - b) })}
                >
                  {looseSizeName(unit, size)}
                  {on && fullPrice > 0 ? <span className="ml-1.5 font-normal">₹{looseSizePrice(fullPrice, size)}</span> : null}
                </button>
              )
            })}
          </div>
          <p className="text-xs text-slate-500">
            Type the price and stock of {looseSizeName(unit, 1)} below. Every size is taken from the same stock, and its price follows.
          </p>
        </>
      ) : null}
    </div>
  )
}
