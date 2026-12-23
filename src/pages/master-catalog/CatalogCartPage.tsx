import { useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Loader2, Zap } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'

import { EmptyState, ErrorState, InlineNotice, LoadingState, PageHeader } from '@/components/common'
import { CART_GRID, CartLineRow } from '@/components/master-catalog/shop/CartLineRow'
import { FloatingBar } from '@/components/master-catalog/shop/FloatingBar'
import { SendResultPanel } from '@/components/master-catalog/shop/SendResultPanel'
import { SetAllDialog } from '@/components/master-catalog/shop/SetAllDialog'
import { Button, OptionSelect } from '@/components/ui'
import { lineProblem, positiveNumber, type CartNumberField } from '@/features/catalog-cart/catalog-cart.logic'
import { useCatalogCartLines, useCatalogCartStore } from '@/features/catalog-cart/catalog-cart.store'
import { clearCatalogSendResult, sendCatalogCart, useCatalogSendStore } from '@/features/catalog-cart/catalog-send.store'
import { useCatalogBranch } from '@/features/catalog-cart/useCatalogShop'
import { usePermissions } from '@/hooks/usePermissions'
import { cn, getDisplayName, parseApiError } from '@/lib/utils'
import type { CatalogCartLine } from '@/types/masterCatalog'

type Filter = 'all' | 'needPrice' | 'notAdded'

const matchesFilter = (line: CatalogCartLine, filter: Filter) =>
  filter === 'all' || (filter === 'notAdded' ? Boolean(line.failure) : lineProblem(line) !== null)

/** Prices and stock for everything ticked in the catalog, then one button adds it all to the shop. */
export function CatalogCartPage() {
  const { t } = useTranslation(['masterCatalog', 'common'])
  const queryClient = useQueryClient()
  const { canManageMasterImports: canAdd } = usePermissions()
  const { branch, branches, cartKey, query: branchesQuery, choose } = useCatalogBranch()
  const lines = useCatalogCartLines(cartKey)
  const setField = useCatalogCartStore((state) => state.setField)
  const setFields = useCatalogCartStore((state) => state.setFields)
  const removeLines = useCatalogCartStore((state) => state.removeLines)
  const send = useCatalogSendStore()
  const mine = send.cartKey === cartKey
  const sending = mine && send.sending
  const result = mine ? send.result : null

  // Which lines a filter shows is fixed when it is clicked: a line must not vanish while its price
  // is being typed. `null` = show everything.
  const [filter, setFilter] = useState<{ value: Filter; keys: Set<string> | null }>({ value: 'all', keys: null })
  const applyFilter = (value: Filter) =>
    setFilter({
      value,
      keys: value === 'all' ? null : new Set(lines.filter((line) => matchesFilter(line, value)).map((line) => line.key)),
    })
  const [setAllOpen, setSetAllOpen] = useState(false)

  const filtered = filter.keys ? lines.filter((line) => filter.keys?.has(line.key)) : lines
  // Every line of the filter was sent or removed: fall back to the whole list.
  const visible = filtered.length > 0 ? filtered : lines
  const activeFilter: Filter = visible === lines ? 'all' : filter.value
  const ready = visible.filter((line) => !lineProblem(line))
  const notReady = visible.length - ready.length
  const withoutStock = ready.filter((line) => positiveNumber(line.openingStock) === null).length
  const needPrice = lines.filter((line) => lineProblem(line)).length
  const notAdded = lines.filter((line) => line.failure).length

  const onChange = useCallback(
    (lineKey: string, field: CartNumberField, value: string) => {
      if (cartKey) {
        setField(cartKey, lineKey, field, value)
      }
    },
    [cartKey, setField],
  )
  const onRemove = useCallback(
    (lineKey: string) => {
      if (cartKey) {
        removeLines(cartKey, [lineKey])
      }
    },
    [cartKey, removeLines],
  )
  const submit = (toSend: CatalogCartLine[]) => {
    if (cartKey && branch) {
      window.scrollTo({ top: 0 })
      void sendCatalogCart(queryClient, cartKey, branch.id, toSend, {
        couldNotAdd: t('cart.couldNotAdd'),
        switchedAccount: t('cart.switchedAccount'),
      })
    }
  }

  useEffect(() => {
    if (!sending) {
      return
    }

    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [sending])

  // Coming back later starts at the list, not at an old result.
  useEffect(
    () => () => {
      if (!useCatalogSendStore.getState().sending) {
        clearCatalogSendResult()
      }
    },
    [],
  )

  const header = (
    <div className="space-y-2">
      <Button asChild variant="ghost" size="sm" className="-ml-3">
        <Link to="/master-catalog">
          <ArrowLeft className="h-4 w-4" />
          {t('cart.back')}
        </Link>
      </Button>
      <PageHeader title={t('cart.title')} description={lines.length > 0 ? t('cart.itemCount', { count: lines.length }) : undefined} />
    </div>
  )

  if (!canAdd) {
    return (
      <div className="space-y-5">
        {header}
        <EmptyState
          title={t('cart.managerOnly')}
          description={t('cart.managerOnlyHint')}
          action={<Button asChild variant="outline"><Link to="/master-catalog">{t('cart.openCatalog')}</Link></Button>}
        />
      </div>
    )
  }

  if (branchesQuery.isLoading) {
    return <LoadingState label={t('loadingData', { ns: 'common' })} variant="list" />
  }

  if (!branch || !cartKey) {
    return (
      <div className="space-y-5">
        {header}
        {branchesQuery.isError ? (
          <ErrorState description={parseApiError(branchesQuery.error).message} onRetry={() => void branchesQuery.refetch()} />
        ) : (
          <EmptyState title={t('shop.noBranch')} action={<Button asChild><Link to="/branches">{t('shop.openBranches')}</Link></Button>} />
        )}
      </div>
    )
  }

  if (sending) {
    const several = send.total > send.handled && send.handled > 0
    return (
      <div className="space-y-5">
        {header}
        <section className="mx-auto flex max-w-xl flex-col items-center rounded-md border border-slate-200 bg-white p-8 text-center" role="status">
          <Loader2 className="h-10 w-10 animate-spin text-primary" />
          <h2 className="mt-4 text-xl font-semibold text-slate-900">{t('cart.sending', { count: send.total })}</h2>
          {several ? (
            <>
              <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                <div className="h-full bg-primary transition-all" style={{ width: `${(send.handled / send.total) * 100}%` }} />
              </div>
              <p className="mt-2 text-sm font-medium text-slate-700">{t('cart.sendingProgress', { handled: send.handled, total: send.total })}</p>
            </>
          ) : null}
          <p className="mt-2 text-sm text-slate-500">{t('cart.sendingHint')}</p>
        </section>
      </div>
    )
  }

  if (result) {
    return (
      <div className="space-y-5">
        <SendResultPanel
          result={result}
          branchName={branches.length > 1 ? getDisplayName(branch) : null}
          onRetry={() => submit(result.notSent)}
          onBackToList={() => {
            if (result.failed.length > 0 && result.notSent.length === 0) {
              applyFilter('notAdded')
            }
            clearCatalogSendResult()
          }}
        />
      </div>
    )
  }

  if (lines.length === 0) {
    return (
      <div className="space-y-5">
        {header}
        <EmptyState
          title={t('cart.empty')}
          description={t('cart.emptyHint')}
          action={<Button asChild><Link to="/master-catalog">{t('cart.openCatalog')}</Link></Button>}
        />
      </div>
    )
  }

  const filters: Array<{ value: Filter; label: string; count: number }> = [
    { value: 'all' as const, label: t('cart.all'), count: lines.length },
    { value: 'needPrice' as const, label: t('cart.needPrice'), count: needPrice },
    { value: 'notAdded' as const, label: t('cart.notAdded'), count: notAdded },
  ].filter((entry) => entry.value === 'all' || entry.count > 0 || entry.value === activeFilter)

  return (
    <div className="animate-fade-in-up space-y-4 pb-36">
      {header}

      <div className="flex flex-wrap items-end justify-between gap-3">
        {branches.length > 1 ? (
          <div className="w-full sm:w-72">
            <p className="mb-1.5 text-sm font-semibold text-slate-700">{t('cart.branch')}</p>
            <OptionSelect
              value={branch.id}
              onValueChange={choose}
              options={branches.map((entry) => ({ value: entry.id, label: getDisplayName(entry) }))}
            />
          </div>
        ) : null}
        <Button variant="outline" className="h-11 max-sm:w-full" onClick={() => setSetAllOpen(true)}>
          <Zap className="h-4 w-4 text-primary" />
          {t('cart.setAll')}
        </Button>
      </div>

      {filters.length > 1 ? (
        <div className="flex flex-wrap gap-2">
          {filters.map((entry) => (
            <button
              key={entry.value}
              type="button"
              aria-pressed={entry.value === activeFilter}
              onClick={() => applyFilter(entry.value)}
              className={cn(
                'flex h-10 cursor-pointer items-center gap-2 rounded-full border px-4 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15',
                entry.value === activeFilter ? 'border-primary bg-accent text-accent-foreground' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300',
              )}
            >
              {entry.label}
              <span className="text-xs font-medium text-slate-500">{entry.count}</span>
            </button>
          ))}
        </div>
      ) : null}

      {withoutStock > 0 && notReady === 0 ? <InlineNotice>{t('cart.noStock', { count: withoutStock })}</InlineNotice> : null}

      <div>
        <div className={cn('hidden px-3 pb-2 text-xs font-semibold text-slate-500', CART_GRID)} aria-hidden>
          <span>{t('cart.product')}</span>
          <span>{t('cart.price')}</span>
          <span>{t('cart.stock')}</span>
          <span>{t('cart.mrp')}</span>
          <span>{t('cart.cost')}</span>
        </div>
        <ul className="space-y-2">
          {visible.map((line) => (
            <CartLineRow key={line.key} line={line} onChange={onChange} onRemove={onRemove} />
          ))}
        </ul>
      </div>

      <FloatingBar>
        {send.sending || notReady > 0 ? (
          <p className="mb-2 text-center text-xs font-medium text-slate-600">
            {send.sending ? t('cart.sendingElsewhere') : ready.length > 0 ? t('cart.stays', { count: notReady }) : t('cart.typePrices')}
          </p>
        ) : null}
        <Button className="h-11 w-full" disabled={ready.length === 0 || send.sending} onClick={() => submit(ready)}>
          {ready.length === 0
            ? t('cart.addNone')
            : t(activeFilter === 'notAdded' ? 'cart.retryCount' : 'cart.addCount', { count: ready.length })}
        </Button>
      </FloatingBar>

      <SetAllDialog open={setAllOpen} onClose={() => setSetAllOpen(false)} lines={visible} onApply={(changes) => setFields(cartKey, changes)} />
    </div>
  )
}
