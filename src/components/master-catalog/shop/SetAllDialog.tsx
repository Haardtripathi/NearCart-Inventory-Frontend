import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button, Checkbox, Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, Input } from '@/components/ui'
import { cartLineTitle, cleanNumberInput, positiveNumber, previewSetAll, type SetAllAction, type SetAllChange } from '@/features/catalog-cart/catalog-cart.logic'
import { cn, formatCurrency } from '@/lib/utils'
import type { CatalogCartLine } from '@/types/masterCatalog'

type Mode = SetAllAction['type']

const EXAMPLES_SHOWN = 4

/** Fills many lines at once, and always shows what will change before it changes. */
export function SetAllDialog({
  open,
  onClose,
  lines,
  onApply,
}: {
  open: boolean
  onClose: () => void
  lines: CatalogCartLine[]
  onApply: (changes: SetAllChange[]) => void
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="max-w-lg">
        <SetAllForm
          lines={lines}
          onApply={(changes) => {
            onApply(changes)
            onClose()
          }}
        />
      </DialogContent>
    </Dialog>
  )
}

function SetAllForm({ lines, onApply }: { lines: CatalogCartLine[]; onApply: (changes: SetAllChange[]) => void }) {
  const { t } = useTranslation('masterCatalog')
  const [pickedMode, setMode] = useState<Mode>('mrp')
  const [percent, setPercent] = useState('5')
  const [stock, setStock] = useState('10')
  const [onlyEmpty, setOnlyEmpty] = useState(true)

  // Many catalog items come without an MRP: then only stock can be set for all.
  const hasMrp = lines.some((line) => positiveNumber(line.mrp) !== null)
  const mode: Mode = hasMrp ? pickedMode : 'stock'
  const percentValue = positiveNumber(percent)
  const stockValue = positiveNumber(stock)
  const action: SetAllAction | null =
    mode === 'mrp'
      ? { type: 'mrp' }
      : mode === 'mrpMinus'
        ? percentValue !== null && percentValue < 100 ? { type: 'mrpMinus', percent: percentValue } : null
        : stockValue !== null ? { type: 'stock', amount: String(stockValue) } : null
  const { changes, withoutMrp } = action ? previewSetAll(lines, action, onlyEmpty) : { changes: [], withoutMrp: 0 }
  const someFilled = lines.some((line) => positiveNumber(mode === 'stock' ? line.openingStock : line.sellingPrice) !== null)
  const show = (value: string) =>
    positiveNumber(value) === null ? t('setAll.empty') : mode === 'stock' ? value : formatCurrency(value)

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        if (changes.length > 0) {
          onApply(changes)
        }
      }}
    >
      <DialogHeader className="pr-10">
        <DialogTitle>{t('setAll.title')}</DialogTitle>
        <DialogDescription>{t('setAll.description', { count: lines.length })}</DialogDescription>
      </DialogHeader>
      <div className="space-y-4">
        {hasMrp ? (
          <div className="flex flex-wrap gap-2">
            {(['mrp', 'mrpMinus', 'stock'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
                className={cn(
                  'h-10 cursor-pointer rounded-full border px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15',
                  mode === value ? 'border-primary bg-accent text-accent-foreground' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300',
                )}
              >
                {t(`setAll.${value}`)}
              </button>
            ))}
          </div>
        ) : null}
        {mode === 'mrpMinus' ? (
          <label className="block space-y-1.5 text-sm font-semibold text-slate-700">
            {t('setAll.percent')}
            <Input inputMode="decimal" value={percent} onChange={(event) => setPercent(cleanNumberInput(event.target.value, 1))} />
            <span className={cn('block text-xs font-medium', action ? 'text-slate-500' : 'text-rose-600')}>
              {t(action ? 'setAll.percentHint' : 'setAll.percentError')}
            </span>
          </label>
        ) : null}
        {mode === 'stock' ? (
          <label className="block space-y-1.5 text-sm font-semibold text-slate-700">
            {t('setAll.amount')}
            <Input inputMode="numeric" value={stock} onChange={(event) => setStock(cleanNumberInput(event.target.value, 0))} />
            {action ? null : <span className="block text-xs font-medium text-rose-600">{t('setAll.amountError')}</span>}
          </label>
        ) : null}
        {someFilled ? (
          <label className="flex cursor-pointer items-center gap-3 text-sm font-medium text-slate-700">
            <Checkbox checked={onlyEmpty} onCheckedChange={(next) => setOnlyEmpty(next === true)} />
            {t(mode === 'stock' ? 'setAll.keepStock' : 'setAll.keepPrices')}
          </label>
        ) : null}
        {action ? (
          <div className="space-y-1.5 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600" aria-live="polite">
            <p className="font-semibold text-slate-900">
              {changes.length > 0 ? t('setAll.willChange', { count: changes.length }) : t('setAll.nothing')}
            </p>
            {changes.slice(0, EXAMPLES_SHOWN).map((change) => (
              <p key={change.key} className="flex justify-between gap-4">
                <span className="min-w-0 truncate">{cartLineTitle(change.line)}</span>
                <span className="shrink-0">
                  {show(change.from)} → <strong className="text-slate-900">{show(change.to)}</strong>
                </span>
              </p>
            ))}
            {changes.length > EXAMPLES_SHOWN ? <p>{t('setAll.more', { count: changes.length - EXAMPLES_SHOWN })}</p> : null}
            {withoutMrp > 0 ? <p>{t('setAll.withoutMrp', { count: withoutMrp })}</p> : null}
          </div>
        ) : null}
        <Button type="submit" className="h-11 w-full" disabled={changes.length === 0}>
          {changes.length > 0 ? t('setAll.apply', { count: changes.length }) : t('setAll.nothing')}
        </Button>
      </div>
    </form>
  )
}
