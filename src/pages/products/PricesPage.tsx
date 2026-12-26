import { useState } from 'react'
import { toast } from 'react-hot-toast'

import { EmptyState, ErrorState, FilterBar, LoadingState, PageHeader, PaginationControls, SearchInput } from '@/components/common'
import { Button, Card, Input, OptionSelect } from '@/components/ui'
import { useCategoryOptions } from '@/features/categories/categories.api'
import { usePriceDrafts } from '@/features/products/price-drafts.store'
import { useChangePricesMutation, useProductsQuery } from '@/features/products/products.api'
import { useDebounce } from '@/hooks/useDebounce'
import { usePermissions } from '@/hooks/usePermissions'
import { cn, formatCurrency, getDisplayName, parseApiError } from '@/lib/utils'
import { AccessDeniedPage } from '@/pages/errors/AccessDeniedPage'
import type { ProductVariant } from '@/types/product'

/** "40,5" as 40.5; anything else that isn't part of a price is dropped while typing. */
const clean = (text: string) => {
  const [whole, ...rest] = text.replace(',', '.').replace(/[^\d.]/g, '').split('.')
  return rest.length > 0 ? `${whole}.${rest.join('').slice(0, 2)}` : whole
}

/** The day's prices: one box per size, saved together. */
export function PricesPage() {
  const canManage = usePermissions().canManageProducts
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState('')
  const [categoryId, setCategoryId] = useState('')
  const [refused, setRefused] = useState<Record<string, string>>({})
  const drafts = usePriceDrafts((state) => state.prices)
  const debouncedSearch = useDebounce(search)
  const categoryOptions = useCategoryOptions()
  const products = useProductsQuery({ page, limit: 30, search: debouncedSearch || undefined, categoryId: categoryId || undefined, status: 'ACTIVE' })
  const save = useChangePricesMutation()
  const typed = Object.entries(drafts)

  if (!canManage) return <AccessDeniedPage />

  const submit = () =>
    save.mutate(
      typed.map(([variantId, sellingPrice]) => ({ variantId, sellingPrice })),
      {
        onSuccess: (result) => {
          usePriceDrafts.getState().forget(result.saved)
          setRefused(Object.fromEntries(result.refused.map((line) => [line.variantId, line.message])))
          if (result.refused.length > 0) toast.error(`${result.refused.length} not saved. Look for the red boxes.`)
          else toast.success(`${result.saved.length} ${result.saved.length === 1 ? 'price' : 'prices'} saved`)
        },
        onError: (error) => toast.error(parseApiError(error).message),
      },
    )

  return (
    <form
      className="animate-fade-in-up space-y-6"
      onSubmit={(event) => {
        event.preventDefault()
        if (typed.length > 0 && !save.isPending) submit()
      }}
    >
      <PageHeader title="Change prices" description="Type the new prices, then save them together. Customers see them as soon as you save." />
      <FilterBar className="grid gap-3 md:grid-cols-2">
        <SearchInput
          value={search}
          placeholder="Search products"
          onChange={(event) => {
            setPage(1)
            setSearch(event.target.value)
          }}
        />
        <OptionSelect
          value={categoryId}
          emptyLabel="All categories"
          options={categoryOptions}
          onValueChange={(value) => {
            setPage(1)
            setCategoryId(value)
          }}
        />
      </FilterBar>
      {products.isPending ? (
        <LoadingState label="Loading products..." variant="list" />
      ) : products.isError ? (
        <ErrorState description={parseApiError(products.error).message} onRetry={() => void products.refetch()} />
      ) : products.data.items.length === 0 ? (
        <EmptyState title="Nothing matches" description="Try another search or category." />
      ) : (
        <Card className="divide-y divide-slate-100">
          {products.data.items.flatMap((product) =>
            product.variants
              // 250 g follows the price of 1 kg.
              .filter((variant) => variant.isActive && !variant.stockVariantId)
              .map((variant) => (
                <PriceRow
                  key={variant.id}
                  name={getDisplayName(product)}
                  variant={variant}
                  text={drafts[variant.id]}
                  problem={refused[variant.id]}
                  onType={(text) => {
                    setRefused((current) => Object.fromEntries(Object.entries(current).filter(([id]) => id !== variant.id)))
                    usePriceDrafts.getState().type(variant.id, clean(text))
                  }}
                />
              )),
          )}
        </Card>
      )}
      <PaginationControls pagination={products.data?.pagination} onPageChange={setPage} />
      {typed.length > 0 ? (
        <div className="sticky bottom-[calc(5.75rem+env(safe-area-inset-bottom))] z-10 flex justify-end gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg lg:bottom-4">
          <Button
            type="button"
            variant="outline"
            disabled={save.isPending}
            onClick={() => {
              usePriceDrafts.getState().clear()
              setRefused({})
            }}
          >
            Undo all
          </Button>
          <Button type="submit" loading={save.isPending} loadingText="Saving...">
            Save {typed.length} {typed.length === 1 ? 'price' : 'prices'}
          </Button>
        </div>
      ) : null}
    </form>
  )
}

function PriceRow({ name, variant, text, problem, onType }: { name: string; variant: ProductVariant; text: string | undefined; problem: string | undefined; onType: (text: string) => void }) {
  const size = getDisplayName(variant)
  const before = Number(variant.sellingPrice)
  const now = Number(text)
  // ₹400 for 40: a slipped finger that would cost the shop customers, or money.
  const farOff = Boolean(text) && now > 0 && before > 0 && (now >= before * 3 || now <= before / 3)
  const note =
    problem ??
    (farOff
      ? `Is that right? It was ${formatCurrency(before)}.`
      : text
        ? `Was ${formatCurrency(before)}`
        : Number(variant.mrp ?? 0) > before
          ? `MRP ${formatCurrency(Number(variant.mrp))}`
          : null)
  return (
    <label className="flex items-center gap-3 px-4 py-2.5">
      <span className="min-w-0 flex-1">
        <span className="block font-medium text-slate-900">{name}</span>
        <span className="block text-sm text-slate-500">
          {size !== name ? size : ''}
          {size !== name && note ? ' · ' : ''}
          {note ? <span className={cn(problem && 'text-rose-700', !problem && farOff && 'text-amber-700')}>{note}</span> : null}
        </span>
      </span>
      <span aria-hidden className="text-slate-500">
        ₹
      </span>
      <Input
        aria-label={`New price of ${[name, size !== name ? size : ''].filter(Boolean).join(' ')}`}
        aria-invalid={Boolean(problem)}
        inputMode="decimal"
        autoComplete="off"
        className={cn('w-28 text-right font-semibold', text && 'border-primary', problem && 'border-rose-500 bg-rose-50')}
        placeholder={String(before)}
        value={text ?? ''}
        onChange={(event) => onType(event.target.value)}
      />
    </label>
  )
}
