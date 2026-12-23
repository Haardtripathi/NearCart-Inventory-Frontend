import { ScanBarcode, ShoppingBasket } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'

import { EmptyState, ErrorState, InlineNotice, LoadingState, PageHeader, PaginationControls, SearchInput } from '@/components/common'
import { BrandPicker } from '@/components/master-catalog/shop/BrandPicker'
import { CatalogItemCard } from '@/components/master-catalog/shop/CatalogItemCard'
import { FloatingBar } from '@/components/master-catalog/shop/FloatingBar'
import { canScanWithCamera } from '@/components/master-catalog/shop/barcode-detector'
import { ScanDialog } from '@/components/master-catalog/shop/ScanDialog'
import { ScanLog, type ScanEntry } from '@/components/master-catalog/shop/ScanLog'
import { SizePickerDialog } from '@/components/master-catalog/shop/SizePickerDialog'
import { Button, OptionSelect, Skeleton } from '@/components/ui'
import { buildCartLine, categoriesWithItems, itemSizes, lineProblem, normalizeBarcode, type CatalogSize } from '@/features/catalog-cart/catalog-cart.logic'
import { useCatalogCartLines, useCatalogCartStore } from '@/features/catalog-cart/catalog-cart.store'
import { useCatalogBranch, useCatalogShopType } from '@/features/catalog-cart/useCatalogShop'
import { lookUpBarcode, useMasterCatalogBrandsQuery, useMasterCatalogCategoryTreeQuery, useMasterCatalogItemsQuery } from '@/features/master-catalog/master-catalog.api'
import { useDebounce } from '@/hooks/useDebounce'
import { usePermissions } from '@/hooks/usePermissions'
import { cn, getDisplayName, parseApiError } from '@/lib/utils'
import type { MasterCatalogCategory, MasterCatalogItem } from '@/types/masterCatalog'

const PAGE_SIZE = 24
const SCANS_SHOWN = 5

type FilterChanges = Partial<Record<'category' | 'brand' | 'q' | 'page', string>>

/** Browse NearCart's catalog, tick the sizes the shop sells, then set prices in the cart. */
export function CatalogShopPage() {
  const { t } = useTranslation(['masterCatalog', 'common'])
  const navigate = useNavigate()
  const { canManageMasterImports: canAdd } = usePermissions()
  const shopType = useCatalogShopType()
  const { branch, branches, cartKey, query: branchesQuery } = useCatalogBranch()
  const lines = useCatalogCartLines(cartKey)
  const addLines = useCatalogCartStore((state) => state.addLines)
  const removeLines = useCatalogCartStore((state) => state.removeLines)

  // Filters live in the address, so Back from the cart returns to the same page of the same list.
  const [params, setParams] = useSearchParams()
  const categoryId = params.get('category') ?? ''
  const brand = params.get('brand') ?? ''
  const q = params.get('q') ?? ''
  const page = Math.max(1, Number(params.get('page')) || 1)
  const setFilters = useCallback(
    (changes: FilterChanges) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          Object.entries({ page: '', ...changes }).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)))
          return next
        },
        { replace: true },
      ),
    [setParams],
  )

  const [searchText, setSearchText] = useState(q)
  const debouncedSearch = useDebounce(searchText.trim())
  useEffect(() => {
    if (debouncedSearch !== q) {
      setFilters({ q: debouncedSearch })
    }
    // Only typing may change the address here, not the other way round.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearch])

  const industryId = shopType.industryId ?? ''
  const treeQuery = useMasterCatalogCategoryTreeQuery(industryId || undefined, true)
  const topCategories = useMemo(() => categoriesWithItems(treeQuery.data), [treeQuery.data])
  const topCategory = topCategories.find(
    (category) => category.id === categoryId || category.children?.some((child) => child.id === categoryId),
  )
  const subCategories = categoriesWithItems(topCategory?.children)
  const brandsQuery = useMasterCatalogBrandsQuery({ industryId, categoryId: categoryId || undefined })
  const itemsQuery = useMasterCatalogItemsQuery({
    industryId,
    page,
    limit: PAGE_SIZE,
    categoryId: categoryId || undefined,
    brand: brand || undefined,
    q: q || undefined,
    isActive: true,
  })
  const items = itemsQuery.data?.items ?? []
  const total = itemsQuery.data?.pagination?.totalItems ?? 0

  /* ---------------------------------------------------------------------------------- the cart */

  const pickedKeys = useMemo(() => new Set(lines.map((line) => line.key)), [lines])
  const withoutPrice = lines.filter((line) => lineProblem(line)).length
  const pick = useCallback(
    (item: MasterCatalogItem, sizes: CatalogSize[]) => {
      if (cartKey) {
        addLines(cartKey, sizes.filter((size) => !size.inShop).map((size) => buildCartLine(item, size)))
      }
    },
    [addLines, cartKey],
  )
  const unpick = useCallback(
    (lineKeys: string[]) => {
      if (cartKey) {
        removeLines(cartKey, lineKeys)
      }
    },
    [cartKey, removeLines],
  )
  const [openItem, setOpenItem] = useState<MasterCatalogItem | null>(null)
  const [pickerOpen, setPickerOpen] = useState(false)
  const openSizes = useCallback((item: MasterCatalogItem) => {
    setOpenItem(item)
    setPickerOpen(true)
  }, [])
  const toggleOnly = useCallback(
    (item: MasterCatalogItem, size: CatalogSize) => (pickedKeys.has(size.key) ? unpick([size.key]) : pick(item, [size])),
    [pick, pickedKeys, unpick],
  )
  const canPick = canAdd && Boolean(cartKey)

  /* ---------------------------------------------------------------------------------- barcodes */

  const [scans, setScans] = useState<ScanEntry[]>([])
  const [cameraOpen, setCameraOpen] = useState(false)
  const nextScanId = useRef(1)

  const scan = async (code: string) => {
    const id = nextScanId.current++
    setScans((current) => [{ id, code, status: 'looking' as const }, ...current].slice(0, SCANS_SHOWN))
    const finish = (entry: Omit<ScanEntry, 'id' | 'code'>) =>
      setScans((current) => current.map((existing) => (existing.id === id ? { id, code, ...entry } : existing)))

    try {
      const found = await lookUpBarcode(code)
      const size = found.item ? itemSizes(found.item).find((entry) => entry.variantTemplateId === found.variantTemplateId) : undefined
      const name = found.item
        ? [getDisplayName(found.item, found.item.canonicalName), size?.label].filter(Boolean).join(' · ')
        : found.shopVariant?.name

      if (found.shopVariant || size?.inShop) {
        finish({ status: 'inShop', name, imageUrl: size?.imageUrl, productId: found.shopVariant?.productId ?? found.item?.inShop?.productId })
      } else if (!found.item || !size) {
        finish({ status: 'unknown' })
      } else if (!canPick || !cartKey) {
        finish({ status: 'found', name, imageUrl: size.imageUrl })
      } else {
        const known = useCatalogCartStore.getState().carts[cartKey]?.some((line) => line.key === size.key)
        pick(found.item, [size])
        finish({ status: known ? 'inList' : 'added', name, imageUrl: size.imageUrl, lineKey: size.key })
      }
    } catch (error) {
      finish({ status: parseApiError(error).statusCode === 404 ? 'unknown' : 'failed' })
    }
  }

  const undoScan = (entry: ScanEntry) => {
    if (entry.lineKey) {
      unpick([entry.lineKey])
    }
    setScans((current) => current.filter((existing) => existing.id !== entry.id))
  }

  // A USB scanner types the digits and presses Enter. Words search as they are typed.
  const onSearchKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== 'Enter') {
      return
    }

    event.preventDefault()
    const code = normalizeBarcode(event.currentTarget.value)

    if (code) {
      setSearchText('')
      void scan(code)
    } else {
      setFilters({ q: searchText.trim() })
    }
  }

  /* --------------------------------------------------------------------------------------- page */

  const header = (
    <PageHeader
      title={t('title')}
      description={t('description')}
      actions={
        <>
          {shopType.industryId ? (
            <OptionSelect
              className="sm:w-auto sm:min-w-[180px]"
              value={shopType.industryId}
              onValueChange={(value) => {
                shopType.choose(value)
                setSearchText('')
                setFilters({ category: '', brand: '', q: '' })
              }}
              options={shopType.options.map((industry) => ({ value: industry.id, label: getDisplayName(industry) }))}
            />
          ) : null}
          {canAdd ? (
            <Button asChild variant={lines.length > 0 ? 'default' : 'outline'} className="h-11 max-sm:hidden">
              <Link to="/master-catalog/cart">
                <ShoppingBasket className="h-4 w-4" />
                {t('cart.title')}
                {lines.length > 0 ? ` (${lines.length})` : ''}
              </Link>
            </Button>
          ) : null}
        </>
      }
    />
  )

  if (shopType.isLoading) {
    return <LoadingState label={t('loadingData', { ns: 'common' })} variant="list" />
  }

  if (shopType.isError) {
    return <ErrorState onRetry={() => void shopType.refetch()} />
  }

  if (!shopType.industryId) {
    return (
      <div className="animate-fade-in-up space-y-5">
        {header}
        <section className="rounded-md border border-slate-200 bg-white p-5">
          <h2 className="text-lg font-semibold text-slate-900">{t('shop.chooseTypeTitle')}</h2>
          <p className="mt-1 text-sm text-slate-500">{t('shop.chooseTypeDescription')}</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {shopType.options.map((industry) => (
              <Button key={industry.id} variant="outline" className="h-11" onClick={() => shopType.choose(industry.id)}>
                {getDisplayName(industry)}
              </Button>
            ))}
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className={cn('animate-fade-in-up space-y-4', lines.length > 0 ? 'pb-28' : '')}>
      {header}

      {canAdd ? null : <InlineNotice>{t('shop.staffNotice')}</InlineNotice>}
      {canAdd && branchesQuery.isSuccess && branches.length === 0 ? (
        <InlineNotice tone="warning" className="flex flex-wrap items-center justify-between gap-3">
          {t('shop.noBranch')}
          <Button asChild size="sm" variant="outline">
            <Link to="/branches">{t('shop.openBranches')}</Link>
          </Button>
        </InlineNotice>
      ) : null}

      <div className="grid gap-3 rounded-md border border-slate-200 bg-white p-3.5 shadow-[0_3px_12px_rgba(15,23,42,0.04)] sm:grid-cols-[minmax(0,1fr)_14rem]">
        <div className="flex gap-2">
          <SearchInput
            className="min-w-0 flex-1"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            aria-label={t('shop.searchPlaceholder')}
            placeholder={t('shop.searchPlaceholder')}
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            onKeyDown={onSearchKeyDown}
          />
          {canScanWithCamera() ? (
            <Button variant="outline" className="h-11" onClick={() => setCameraOpen(true)}>
              <ScanBarcode className="h-5 w-5" />
              <span className="max-sm:sr-only">{t('shop.scan')}</span>
            </Button>
          ) : null}
        </div>
        <BrandPicker brands={brandsQuery.data?.items ?? []} value={brand} onChange={(value) => setFilters({ brand: value })} />
      </div>

      {cameraOpen ? null : <ScanLog entries={scans} canAdd={canAdd} onUndo={undoScan} onDismiss={() => setScans([])} />}

      {treeQuery.isLoading ? (
        <div className="flex gap-2">{[1, 2, 3, 4].map((key) => <Skeleton key={key} className="h-10 w-28" />)}</div>
      ) : (
        <div className="space-y-2">
          <CategoryChips
            categories={topCategories}
            activeId={topCategory?.id ?? ''}
            allLabel={t('shop.allCategories')}
            onPick={(id) => setFilters({ category: id, brand: '' })}
          />
          {subCategories.length > 1 ? (
            <CategoryChips
              small
              categories={subCategories}
              activeId={categoryId === topCategory?.id ? '' : categoryId}
              allLabel={t('shop.allCategories')}
              onPick={(id) => setFilters({ category: id || topCategory?.id || '', brand: '' })}
            />
          ) : null}
        </div>
      )}

      {itemsQuery.isError && items.length === 0 ? (
        <ErrorState description={parseApiError(itemsQuery.error).message} onRetry={() => void itemsQuery.refetch()} />
      ) : itemsQuery.isLoading ? (
        <div className={GRID}>{Array.from({ length: 12 }, (_, key) => <Skeleton key={key} className="h-72" />)}</div>
      ) : items.length === 0 ? (
        <EmptyState
          title={t('shop.nothingFound')}
          description={t('shop.nothingFoundHint')}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  setSearchText('')
                  setFilters({ category: '', brand: '', q: '' })
                }}
              >
                {t('clearFilters', { ns: 'common' })}
              </Button>
              {canAdd ? (
                <Button asChild>
                  <Link to="/products/new">{t('shop.addByHand')}</Link>
                </Button>
              ) : null}
            </div>
          }
        />
      ) : (
        <>
          <p className="text-sm text-slate-500">{t('shop.productCount', { count: total })}</p>
          <div className={cn(GRID, 'transition-opacity', itemsQuery.isPlaceholderData ? 'opacity-60' : '')} aria-busy={itemsQuery.isPlaceholderData}>
            {items.map((item) => (
              <CatalogItemCard
                key={item.id}
                item={item}
                pickedCount={itemSizes(item).filter((size) => pickedKeys.has(size.key)).length}
                canAdd={canPick}
                onOpen={openSizes}
                onToggleOnly={toggleOnly}
              />
            ))}
          </div>
          <PaginationControls
            pagination={itemsQuery.data?.pagination}
            onPageChange={(next) => {
              setFilters({ page: String(next) })
              window.scrollTo({ top: 0 })
            }}
          />
        </>
      )}

      {lines.length > 0 && canAdd ? (
        <FloatingBar>
          <div className="flex items-center gap-3">
            <ShoppingBasket className="h-6 w-6 shrink-0 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-slate-900">{t('shop.barTitle', { count: lines.length })}</p>
              <p className="truncate text-xs text-slate-500">
                {withoutPrice > 0 ? t('shop.needPrice', { count: withoutPrice }) : t('shop.ready')}
                {branches.length > 1 && branch ? ` · ${getDisplayName(branch)}` : ''}
              </p>
            </div>
            <Button className="h-11" onClick={() => navigate('/master-catalog/cart')}>
              {t('shop.setPrices')}
            </Button>
          </div>
        </FloatingBar>
      ) : null}

      <SizePickerDialog
        item={openItem}
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        pickedKeys={pickedKeys}
        canAdd={canPick}
        onPick={pick}
        onUnpick={unpick}
      />
      <ScanDialog
        open={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onCode={(code) => void scan(code)}
        entries={scans}
        canAdd={canAdd}
        onUndo={undoScan}
        onDismiss={() => setScans([])}
      />
    </div>
  )
}

const GRID = 'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6'

function CategoryChips({
  categories,
  activeId,
  allLabel,
  onPick,
  small = false,
}: {
  categories: MasterCatalogCategory[]
  activeId: string
  allLabel: string
  onPick: (id: string) => void
  small?: boolean
}) {
  const chips = [{ id: '', label: allLabel, count: undefined as number | undefined }].concat(
    categories.map((category) => ({ id: category.id, label: getDisplayName(category, category.code), count: category.itemCount })),
  )

  return (
    <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
      {chips.map((chip) => {
        const active = chip.id === activeId
        return (
          <button
            key={chip.id || 'all'}
            type="button"
            aria-pressed={active}
            onClick={() => onPick(chip.id)}
            className={cn(
              'flex shrink-0 cursor-pointer items-center gap-2 rounded-full border font-semibold transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15',
              small ? 'h-9 px-3.5 text-[0.8rem]' : 'h-10 px-4 text-sm',
              active ? 'border-primary bg-accent text-accent-foreground' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300',
            )}
          >
            {chip.label}
            {chip.count === undefined ? null : <span className="text-xs font-medium text-slate-500">{chip.count}</span>}
          </button>
        )
      })}
    </div>
  )
}
