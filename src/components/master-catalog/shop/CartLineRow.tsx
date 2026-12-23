import { AlertCircle, Trash2 } from 'lucide-react'
import { memo } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Input } from '@/components/ui'
import { cartLineTitle, cleanNumberInput, lineProblem, type CartNumberField } from '@/features/catalog-cart/catalog-cart.logic'
import { cn, formatCurrency } from '@/lib/utils'
import type { CatalogCartLine } from '@/types/masterCatalog'
import { CatalogPhoto } from './CatalogPhoto'

/** Columns shared by the header and the rows from `md` up; below that every line is its own card. */
export const CART_GRID = 'md:grid md:grid-cols-[minmax(0,1fr)_repeat(4,minmax(5.5rem,7.5rem))_2.5rem] md:items-start md:gap-3'

const FIELDS: Array<{ field: CartNumberField; label: string; placeholder: string; rupees: boolean }> = [
  { field: 'sellingPrice', label: 'cart.price', placeholder: '', rupees: true },
  { field: 'openingStock', label: 'cart.stock', placeholder: '0', rupees: false },
  { field: 'mrp', label: 'cart.mrp', placeholder: 'cart.none', rupees: true },
  { field: 'costPrice', label: 'cart.cost', placeholder: 'cart.optional', rupees: true },
]

/** Enter goes down the same column, like in a spreadsheet; Shift+Enter goes up. */
function moveWithEnter(event: React.KeyboardEvent<HTMLInputElement>) {
  if (event.key !== 'Enter') {
    return
  }

  event.preventDefault()
  const column = event.currentTarget.dataset.column
  const inputs = Array.from(document.querySelectorAll<HTMLInputElement>(`input[data-column="${column}"]`))
  inputs[inputs.indexOf(event.currentTarget) + (event.shiftKey ? -1 : 1)]?.focus()
}

/** One size in the cart with its four amounts. */
export const CartLineRow = memo(function CartLineRow({
  line,
  onChange,
  onRemove,
}: {
  line: CatalogCartLine
  onChange: (lineKey: string, field: CartNumberField, value: string) => void
  onRemove: (lineKey: string) => void
}) {
  const { t } = useTranslation('masterCatalog')
  const problem = lineProblem(line)
  const missing = problem?.code === 'missingPrice'
  const title = cartLineTitle(line)
  const problemId = `problem-${line.key}`

  return (
    <li
      className={cn(
        'rounded-md border bg-white p-3',
        line.failure || (problem && !missing) ? 'border-rose-300' : missing ? 'border-amber-300' : 'border-slate-200',
      )}
    >
      {line.failure ? (
        <p className="mb-3 flex items-center gap-2 rounded-md bg-rose-50 px-3 py-2 text-sm font-medium text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          {line.failure}
        </p>
      ) : null}
      <div className={cn('relative', CART_GRID)}>
        <div className="flex min-w-0 items-center gap-3 pr-10 md:pr-0">
          <CatalogPhoto src={line.imageUrl} name={line.itemName} className="h-14 w-14 shrink-0" />
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm font-semibold leading-5 text-slate-900">{line.itemName}</p>
            <p className="text-xs text-slate-500">{[line.sizeName, line.brand].filter(Boolean).join(' · ')}</p>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 md:contents">
          {FIELDS.map(({ field, label, placeholder, rupees }) => {
            const wrong = field === 'sellingPrice' ? problem : null
            const decimals = rupees ? 2 : line.stockUnit ? 3 : 0
            return (
              <label key={field} className="block min-w-0">
                <span className="mb-1 block text-xs font-semibold text-slate-600 md:sr-only">
                  {t(label)}
                  {field === 'openingStock' && line.stockUnit ? ` (${line.stockUnit})` : ''}
                </span>
                <span className="relative block">
                  {rupees ? <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-slate-500">₹</span> : null}
                  <Input
                    data-column={field}
                    aria-label={`${t(label)}: ${title}`}
                    aria-invalid={Boolean(wrong)}
                    aria-describedby={wrong ? problemId : undefined}
                    inputMode={decimals > 0 ? 'decimal' : 'numeric'}
                    autoComplete="off"
                    placeholder={placeholder === '0' || !placeholder ? placeholder : t(placeholder)}
                    className={cn(
                      rupees ? 'pl-7 pr-2' : 'px-3',
                      wrong ? (missing ? 'border-amber-400 bg-amber-50' : 'border-rose-400 bg-rose-50') : '',
                    )}
                    value={line[field]}
                    onChange={(event) => onChange(line.key, field, cleanNumberInput(event.target.value, decimals))}
                    onFocus={(event) => event.currentTarget.select()}
                    onKeyDown={moveWithEnter}
                  />
                </span>
                {wrong ? (
                  <span id={problemId} className={cn('mt-1 block text-xs font-semibold', missing ? 'text-amber-700' : 'text-rose-600')}>
                    {t(`cart.${wrong.code}`, { mrp: wrong.code === 'aboveMrp' ? formatCurrency(wrong.mrp) : undefined })}
                  </span>
                ) : null}
              </label>
            )
          })}
        </div>
        <Button
          size="icon"
          variant="ghost"
          className="absolute right-0 top-0 md:static"
          aria-label={t('cart.remove', { name: title })}
          onClick={() => onRemove(line.key)}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
    </li>
  )
})
